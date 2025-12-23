import { ConnectButton } from '@rainbow-me/rainbowkit';
import '../styles/Header.css';

export function Header() {
  return (
    <header className="header">
      <div className="header-brand">
        <div className="header-mark" aria-hidden>◆</div>
        <div>
          <p className="eyebrow">Shadow AMM</p>
          <h1 className="title">Private liquidity for cUSDC ↔ ETH</h1>
        </div>
      </div>
      <div className="header-actions">
        <span className="pill">Sepolia</span>
        <ConnectButton />
      </div>
    </header>
  );
}
