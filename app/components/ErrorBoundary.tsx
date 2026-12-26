'use client';

import React from 'react';

type ErrorBoundaryProps = {
  children: React.ReactNode;
  onReset?: () => void;
};

type ErrorBoundaryState = {
  hasError: boolean;
  message: string;
};

export default class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Failed to load point cloud model.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('PointCloud ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-black px-6 text-center text-white">
          <div className="max-w-md rounded-2xl border border-red-500/30 bg-zinc-950/90 p-6 backdrop-blur-md">
            <h2 className="text-base font-semibold text-red-400">
              Could not render this model file
            </h2>
            <p className="mt-2 text-xs text-zinc-400">{this.state.message}</p>
            {this.props.onReset && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  this.props.onReset?.();
                }}
                className="mt-4 rounded-lg border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
              >
                Load default model
              </button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
