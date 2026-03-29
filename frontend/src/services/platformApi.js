const API_BASE_URL = process.env.REACT_APP_API_BASE_URL || 'http://localhost:8080';

export async function fetchPlatformProfile() {
  const response = await fetch(`${API_BASE_URL}/api/platform/profile`);

  if (!response.ok) {
    throw new Error(`Profile request failed with status ${response.status}`);
  }

  return response.json();
}
