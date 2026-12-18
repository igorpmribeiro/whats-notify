// O erro do axios carrega headers (token) e body (nome, telefone, mensagem).
// Aqui sai somente o necessário para diagnosticar, nunca o objeto inteiro.
const describeError = (error) => {
	const info = { message: error?.message || 'Unknown error' };
	if (error?.code) info.code = error.code;

	if (error?.response) {
		info.status = error.response.status;
		const contentType = error.response.headers?.['content-type'];
		if (contentType) info.contentType = String(contentType);
	}

	if (error?.config?.url) {
		info.method = String(error.config.method || 'get').toUpperCase();
		try {
			info.host = new URL(error.config.url).host;
		} catch {
			// URL inválida: segue sem o host
		}
	}

	return info;
};

const logError = (context, error) => {
	console.error(context, JSON.stringify(describeError(error)));
};

export { describeError, logError };
