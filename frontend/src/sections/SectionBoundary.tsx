import React from 'react';

interface Props {
  /** Names the section in the log. */
  label: string;
  /** A section that failed is tried again when this changes (the editor's next edit). */
  resetKey: unknown;
  children: React.ReactNode;
}

/** A section that throws while it renders is skipped and logged: a bad revision never takes the page down. */
class SectionBoundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error(`PageRenderer: ${this.props.label} failed to render and is skipped`, error);
  }

  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default SectionBoundary;
