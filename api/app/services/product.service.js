// Dados do pedido lidos da API da loja (fonte confiável, ao contrário do webhook)
class ProductService {
	constructor(customerApiClient) {
		this.customerApiClient = customerApiClient;
	}

	async getOrderDetails(orderId) {
		let data;
		try {
			data = await this.customerApiClient.getOrder(orderId);
		} catch {
			// O CustomerApiClient já registra a falha
			throw new Error('Failed to fetch order details');
		}

		const order = data?.order;
		if (!order) {
			throw new Error('Order not found in store API');
		}

		// O total do pedido (já com frete e descontos) vem em order.totals
		const orderTotal = order.totals?.find((total) => total.code === 'ot_total');
		const totalValue = orderTotal?.value ?? data.totalValue ?? null;
		const phones = order.customer?.phones || {};

		return {
			productNames: (order.products || []).map((product) => product.name),
			totalValue: typeof totalValue === 'number' ? totalValue : null,
			statusLabel: order.statusDescription || null,
			customerName: order.customer?.name || '',
			// O principal vem primeiro: é o preferido para o envio
			phones: [phones.primary, phones.cellphone].filter(Boolean),
		};
	}
}

export { ProductService };
