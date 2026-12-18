import axios from 'axios';
import { logError } from '../utils/safe-log.js';

const REQUEST_TIMEOUT_MS = 15000;

class ChatProClient {
	constructor(baseUrl, instanceId, apiKey) {
		this.baseUrl = baseUrl;
		this.instanceId = instanceId;
		this.apiKey = apiKey;
	}

	async request(method, path, data) {
		try {
			const response = await axios({
				method,
				url: `${this.baseUrl}${this.instanceId}/api/v1/${path}`,
				headers: {
					accept: 'application/json',
					Authorization: `${this.apiKey}`,
					'Content-Type': 'application/json',
				},
				data,
				timeout: REQUEST_TIMEOUT_MS,
			});
			return response.data;
		} catch (error) {
			logError(`ChatPro request failed (${path}):`, error);
			throw error;
		}
	}

	sendMessage(to, message) {
		return this.request('POST', 'send_message', { number: to, message });
	}

	getStatus() {
		return this.request('GET', 'status');
	}

	qrCodeGenerate() {
		return this.request('GET', 'generate_qrcode');
	}
}

export { ChatProClient };
