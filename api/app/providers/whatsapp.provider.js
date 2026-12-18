// Integração com ChatPro API

class IWhatsAppProvider {
	sendMessage(to, message) {
		throw new Error('Method not implemented');
	}
}

class ChatProWhatsAppProvider extends IWhatsAppProvider {
	constructor(chatProClient) {
		super();
		this.chatProClient = chatProClient;
	}

	// O ChatProClient já registra a falha (sem dados sensíveis)
	async sendMessage(to, message) {
		try {
			return await this.chatProClient.sendMessage(to, message);
		} catch {
			throw new Error('Failed to send WhatsApp message');
		}
	}
}

export { IWhatsAppProvider, ChatProWhatsAppProvider };
