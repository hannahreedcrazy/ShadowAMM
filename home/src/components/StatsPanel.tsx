import { ethers } from 'ethers';
import { formatUnits } from 'viem';

import { CUSDC_DECIMALS } from '../config/contracts';
import '../styles/Panels.css';

type Props = {
  poolState?: readonly [bigint, bigint, bigint];
};

export function StatsPanel({ poolState }: Props) {
  const ethReserve = poolState?.[0] ?? 0n;
  const cusdcReserve = poolState?.[1] ?? 0n;
  const lpSupply = poolState?.[2] ?? 0n;

  const price =
    ethReserve > 0n
      ? (Number(cusdcReserve) / 1_000_000) / Number(ethers.formatEther(ethReserve))
      : null;

  return (
    <div className="card stats">
      <div className="stat">
        <p className="label">ETH in pool</p>
        <h4>{formatUnits(ethReserve, 18)}</h4>
      </div>
      <div className="stat">
        <p className="label">cUSDC in pool</p>
        <h4>{formatUnits(cusdcReserve, CUSDC_DECIMALS)}</h4>
      </div>
      <div className="stat">
        <p className="label">LP supply</p>
        <h4>{lpSupply.toString()}</h4>
      </div>
      <div className="stat">
        <p className="label">Price</p>
        <h4>{price ? `${price.toFixed(2)} cUSDC / ETH` : '—'}</h4>
      </div>
    </div>
  );
}
