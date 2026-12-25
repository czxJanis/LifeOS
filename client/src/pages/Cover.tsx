import React from 'react';
import { Icon } from '../components/ui';

export function Cover({ onEnter }: { onEnter: () => void }) {
  const [loaded, setLoaded] = React.useState(false);

  return (
    <div className="cover">
      <div className="cover-overlay" />
      <div className="cover-content">
        <h1 className="cover-title">
          <span className="cover-title-main">Life OS</span>
        </h1>
        <button className="cover-enter" onClick={onEnter}>
          <span>Enter</span>
          <Icon name="arrow" size={16} />
        </button>
      </div>
      <img
        src="/backgrounds/cover.jpg?v=2"
        alt=""
        className="cover-img"
        onLoad={() => setLoaded(true)}
        style={{ opacity: loaded ? 1 : 0 }}
      />
    </div>
  );
}
