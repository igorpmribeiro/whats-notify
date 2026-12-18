import axios from 'axios';
import { createClient } from '@supabase/supabase-js';
import { logError } from '../utils/safe-log.js';

const REQUEST_TIMEOUT_MS = 15000;

class CustomerApiClient {
	constructor(baseUrl, apiKey, storeId, supabaseConfig) {
		this.baseUrl = baseUrl;
		this.apiKey = apiKey;
		this.storeId = storeId;

		// Initialize Supabase client with service role key (bypasses RLS)
		this.supabase = createClient(
			supabaseConfig.url,
			supabaseConfig.serviceRoleKey,
		);
	}

	async getAccessToken(forceRefresh = false) {
		// 1. Tentar usar token armazenada no Supabase (se não for forceRefresh)
		if (!forceRefresh) {
			try {
				const { data, error } = await this.supabase
					.from('api_tokens')
					.select('access_token')
					.eq('app_name', 'wpp_app')
					.single();

				if (!error && data?.access_token) {
					if (process.env.NODE_ENV !== 'production') {
						console.log(`🔑 Using cached token for app wpp_app`);
					}
					return data.access_token;
				}
			} catch (error) {
				logError('Error accessing Supabase store:', error);
			}
		}

		// 2. Se não tiver token armazenada ou forceRefresh, autenticar na API
		return await this.authenticateAndStoreToken();
	}

	async authenticateAndStoreToken() {
		try {
			const credentials = Buffer.from(
				`${this.storeId}:${this.apiKey}`,
			).toString('base64');
			const options = {
				method: 'POST',
				url: `${this.baseUrl}oauth`,
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Basic ${credentials}`,
				},
				timeout: REQUEST_TIMEOUT_MS,
			};

			const response = await axios(options);

			if (response.status === 200) {
				const token = response.data.token;
				await this.updateTokenInSupabase(token);

				if (process.env.NODE_ENV !== 'production') {
					console.log(`🔑 Token obtained for store ${this.storeId}`);
				}
				return token;
			}
		} catch (error) {
			// Verificar se o erro 403 indica que a token já existe no servidor da API
			if (error.response?.status === 403) {
				const errorMessage = error.response?.data?.message || '';

				if (
					errorMessage ===
					'Access token already been created to this authentication.'
				) {
					// Token já existe no servidor, buscar do Supabase
					if (process.env.NODE_ENV !== 'production') {
						console.log(
							'⚠️ Token already exists on API server, fetching from Supabase',
						);
					}

					const { data, error: supabaseError } = await this.supabase
						.from('api_tokens')
						.select('access_token')
						.eq('app_name', 'wpp_app')
						.single();

					if (!supabaseError && data?.access_token) {
						if (process.env.NODE_ENV !== 'production') {
							console.log(`🔑 Using cached token for app wpp_app`);
						}
						return data.access_token;
					}

					throw new Error(
						'Token already exists on API but not found in Supabase. Please contact support.',
					);
				}
			}

			logError('Error authenticating:', error);
			throw error;
		}
	}

	async updateTokenInSupabase(token) {
		try {
			const { error } = await this.supabase.from('api_tokens').upsert(
				{
					app_name: 'wpp_app',
					access_token: token,
				},
				{
					onConflict: 'app_name',
					ignoreDuplicates: false,
				},
			);

			if (error) {
				logError('Error upserting token in Supabase:', error);
			} else if (process.env.NODE_ENV !== 'production') {
				console.log(`✅ Token saved for app wpp_app`);
			}
		} catch (error) {
			logError('Error saving token to Supabase store:', error);
		}
	}

	requestOrder(orderId, token) {
		return axios({
			method: 'GET',
			url: `${this.baseUrl}order/${encodeURIComponent(orderId)}`,
			headers: {
				'access-token': token,
				'Content-Type': 'application/json',
			},
			timeout: REQUEST_TIMEOUT_MS,
		});
	}

	async getOrder(orderId) {
		const token = await this.getAccessToken();

		try {
			return (await this.requestOrder(orderId, token)).data;
		} catch (error) {
			const tokenExpired =
				error.response?.status === 403 &&
				error.response?.data?.message === 'Access token is missing or invalid.';

			if (!tokenExpired) {
				logError('Error fetching order:', error);
				throw error;
			}
		}

		// Token inválido ou expirado: renova e tenta uma única vez
		const newToken = await this.getAccessToken(true);
		try {
			return (await this.requestOrder(orderId, newToken)).data;
		} catch (error) {
			logError('Error fetching order after token refresh:', error);
			throw error;
		}
	}
}

export { CustomerApiClient };
