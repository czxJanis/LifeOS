import { Component, type ReactNode } from 'react';

export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error('[page]', error); }
  render() {
    if (this.state.failed) return <section className="card" role="alert"><h2>页面暂时无法显示</h2><p className="card-sub">请重试，或从导航切换到其他页面。</p><button className="btn primary" onClick={() => this.setState({ failed: false })}>重试</button></section>;
    return this.props.children;
  }
}
