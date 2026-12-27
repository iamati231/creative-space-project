import api from './api';

const mockResponse = ({ status, retryAfter = null, body = null, jsonError = false }) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => (name === 'Retry-After' ? retryAfter : null) },
  json: () => (jsonError ? Promise.reject(new Error('no body')) : Promise.resolve(body)),
});

describe('api 401 during a re-login', () => {
  afterEach(() => {
    api.setRenewedToken(null);
    api.setUnauthorizedHandler(null);
  });

  it('repeats a request that was under way when the login was renewed, without asking again', async () => {
    let answer;
    global.fetch = jest.fn()
      .mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }))
      .mockResolvedValue(mockResponse({ status: 200, body: { data: [] } }));
    const ask = jest.fn();
    api.setUnauthorizedHandler(ask);

    const request = api.pagesList('old');
    api.setRenewedToken('new');
    answer(mockResponse({ status: 401, jsonError: true }));

    await expect(request).resolves.toEqual({ data: [] });
    expect(ask).not.toHaveBeenCalled();
    expect(global.fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer new');
  });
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

  describe('fetchPage', () => {
    it('returns the page the API serves', async () => {
      const page = { slug: 'home', title: 'Start', content: [] };
      global.fetch = jest.fn().mockResolvedValue(mockResponse({ status: 200, body: { success: true, data: page } }));

      await expect(api.fetchPage('home')).resolves.toEqual(page);
      expect(global.fetch).toHaveBeenCalledWith('/api/pages/home');
    });

    it('encodes the slug into the path', async () => {
      global.fetch = jest.fn().mockResolvedValue(mockResponse({ status: 200, body: { data: {} } }));

      await api.fetchPage('a/b?c');
      expect(global.fetch).toHaveBeenCalledWith('/api/pages/a%2Fb%3Fc');
    });

    it('answers null for a page that does not exist or is not published (the API does not tell them apart)', async () => {
      global.fetch = jest.fn().mockResolvedValue(mockResponse({ status: 404 }));

      await expect(api.fetchPage('entwurf')).resolves.toBeNull();
    });
  });

  describe.each([
    ['fetchContent', () => api.fetchContent('de')],
    ['fetchPage', () => api.fetchPage('home')],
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
