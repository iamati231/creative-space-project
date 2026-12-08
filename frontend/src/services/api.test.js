import api from './api';

const mockResponse = ({ status, retryAfter = null, body = null, jsonError = false }) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => (name === 'Retry-After' ? retryAfter : null) },
  json: () => (jsonError ? Promise.reject(new Error('no body')) : Promise.resolve(body)),
});

describe('api 429 handling', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('submitContact surfaces the backend message plus Retry-After', async () => {
    global.fetch = jest.fn().mockResolvedValue(mockResponse({
      status: 429,
      retryAfter: '42',
      body: { success: false, message: 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.', data: null },
    }));

    await expect(api.submitContact(new FormData())).rejects.toThrow(
      'Zu viele Anfragen. Bitte versuchen Sie es später erneut. (42s)'
    );
  });

  it('login surfaces the backend message plus Retry-After', async () => {
    global.fetch = jest.fn().mockResolvedValue(mockResponse({
      status: 429,
      retryAfter: '30',
      body: { success: false, message: 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.', data: null },
    }));

    await expect(api.login('user', 'pass')).rejects.toThrow(
      'Zu viele Anfragen. Bitte versuchen Sie es später erneut. (30s)'
    );
  });

  it('login falls back to a generic message when a 429 body cannot be parsed', async () => {
    global.fetch = jest.fn().mockResolvedValue(mockResponse({ status: 429, jsonError: true }));

    await expect(api.login('user', 'pass')).rejects.toThrow(
      'Zu viele Anfragen. Bitte versuchen Sie es später erneut.'
    );
  });

  it('login keeps its existing non-429 error handling unchanged', async () => {
    global.fetch = jest.fn().mockResolvedValue(mockResponse({ status: 401, jsonError: true }));

    await expect(api.login('user', 'wrong')).rejects.toThrow('Login fehlgeschlagen');
  });

  describe.each([
    ['fetchContent', () => api.fetchContent('de')],
    ['fetchBranding', () => api.fetchBranding()],
    ['fetchSettings', () => api.fetchSettings()],
    ['fetchUiSettings', () => api.fetchUiSettings()],
  ])('%s', (name, call) => {
    it('surfaces the backend message plus Retry-After on 429', async () => {
      global.fetch = jest.fn().mockResolvedValue(mockResponse({
        status: 429,
        retryAfter: '15',
        body: { success: false, message: 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.', data: null },
      }));

      await expect(call()).rejects.toThrow('Zu viele Anfragen. Bitte versuchen Sie es später erneut. (15s)');
    });

    it('keeps its existing non-429 error handling unchanged', async () => {
      global.fetch = jest.fn().mockResolvedValue(mockResponse({ status: 500 }));

      await expect(call()).rejects.toThrow('500');
    });
  });
});
