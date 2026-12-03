import React from 'react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
}

// Last-resort safety net: catches render-time crashes anywhere below it so a bad
// content/settings value white-screens a section instead of the whole app.
class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '4rem 1.5rem', textAlign: 'center' }}>
          <h1>Etwas ist schiefgelaufen</h1>
          <p>Bitte lade die Seite neu. Falls das Problem bestehen bleibt, kontaktiere den Support.</p>
          <button onClick={() => window.location.reload()}>Seite neu laden</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
