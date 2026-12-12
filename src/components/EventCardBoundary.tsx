import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useI18n } from '../i18n-context';

type EventCardBoundaryProps = {
  children: ReactNode;
  eventId: string;
  fallbackMessage: string;
};

type EventCardBoundaryState = {
  hasError: boolean;
};

function EventCardFallback({ message }: { message: string }) {
  return <p className="row row-fallback">{message}</p>;
}

class EventCardBoundaryInner extends Component<EventCardBoundaryProps, EventCardBoundaryState> {
  state: EventCardBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`Event card failed to render: ${this.props.eventId}`, error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return <EventCardFallback message={this.props.fallbackMessage} />;
    }

    return this.props.children;
  }
}

export function EventCardBoundary(props: Omit<EventCardBoundaryProps, 'fallbackMessage'>) {
  const { copy } = useI18n();
  return <EventCardBoundaryInner {...props} fallbackMessage={copy.row.fallback} />;
}
