import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Shown instead of the children after they crash. Default: nothing. */
  fallback?: ReactNode;
};

/**
 * Catches errors thrown while rendering its children, so one broken part of a page (e.g. a homepage
 * block that gets data it doesn't expect) disappears instead of blanking the whole page.
 * React only offers this as a class component.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("A page section failed to render", error, info.componentStack);
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
