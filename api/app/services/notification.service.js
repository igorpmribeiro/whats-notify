import { createHash } from 'node:crypto';

class INotificationService {
	sendWhatsAppNotification(phoneNumber, message) {
		throw new Error('Method not implemented');
	}
}

class WhatsNotificationService extends INotificationService {
	constructor(whatsAppClient) {
		super();
		this.whatsAppClient = whatsAppClient;
		// Cache para evitar mensagens duplicadas
		this.sentMessages = new Map();
		this.messageTimeout = 300000; // 300 segundos
	}

	// Hash do conteúdo inteiro: usar só o início da mensagem descartava avisos de
	// pedidos diferentes do mesmo cliente
	generateMessageHash(phoneNumber, message) {
		return createHash('sha256')
			.update(`${phoneNumber}:${message}`)
			.digest('hex');
	}

	// Verificar se a mensagem já foi enviada recentemente
	isDuplicateMessage(hash) {
		const now = Date.now();
		const lastSent = this.sentMessages.get(hash);

		if (lastSent && now - lastSent < this.messageTimeout) {
			return true;
		}

		return false;
	}

	// Limpar mensagens antigas do cache
	cleanOldMessages() {
		const now = Date.now();
		let cleanedCount = 0;
		for (const [hash, timestamp] of this.sentMessages.entries()) {
			if (now - timestamp > this.messageTimeout) {
				this.sentMessages.delete(hash);
				cleanedCount++;
			}
		}
		if (cleanedCount > 0 && process.env.NODE_ENV !== 'production') {
			console.log(`🧹 Cleaned ${cleanedCount} old message(s) from cache`);
		}
	}

	async sendWhatsAppNotification(phoneNumber, message) {
		let reservedHash = null;
		try {
			// Validar dados de entrada
			if (!phoneNumber || !message) {
				throw new Error('Phone number and message are required');
			}

			// Normalizar número de telefone
			const normalizedPhone = phoneNumber.replace(/\D/g, '');
			if (normalizedPhone.length < 10) {
				throw new Error('Invalid phone number format');
			}

			// Gerar hash para verificar duplicata
			const messageHash = this.generateMessageHash(normalizedPhone, message);

			// Verificar se é mensagem duplicada
			if (this.isDuplicateMessage(messageHash)) {
				if (process.env.NODE_ENV !== 'production') {
					console.log(
						`🚫 Duplicate message detected for ${normalizedPhone.slice(-4)} - skipping`,
					);
				}
				return { success: true, skipped: true, reason: 'duplicate' };
			}

			// Limpar mensagens antigas periodicamente
			if (this.sentMessages.size > 100) {
				this.cleanOldMessages();
			}

			// Reserva antes do envio: o webhook chega repetido em 1-2s, com o
			// primeiro envio ainda em andamento
			this.sentMessages.set(messageHash, Date.now());
			reservedHash = messageHash;

			// Enviar a mensagem
			const result = await this.whatsAppClient.sendMessage(
				normalizedPhone,
				message,
			);

			// Log otimizado apenas em desenvolvimento
			if (process.env.NODE_ENV !== 'production') {
				console.log(
					`✅ Message sent to ${normalizedPhone.slice(-4)}: ${message.substring(0, 30)}...`,
				);
			}

			return { success: true, skipped: false, result };
		} catch (error) {
			// Falhou: libera a reserva para permitir nova tentativa
			if (reservedHash) this.sentMessages.delete(reservedHash);
			console.error('Error sending WhatsApp notification:', error.message);
			throw new Error('Failed to send WhatsApp notification');
		}
	}

	// Método para obter estatísticas do cache (útil para monitoramento)
	getCacheStats() {
		const now = Date.now();
		let activeMessages = 0;
		let expiredMessages = 0;

		for (const [hash, timestamp] of this.sentMessages.entries()) {
			if (now - timestamp < this.messageTimeout) {
				activeMessages++;
			} else {
				expiredMessages++;
			}
		}

		return {
			totalCached: this.sentMessages.size,
			activeMessages,
			expiredMessages,
			timeoutMinutes: this.messageTimeout / 60000,
		};
	}
}

export { INotificationService, WhatsNotificationService };
