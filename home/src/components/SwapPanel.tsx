import { useEffect, useState } from 'react';
import { Contract, ethers } from 'ethers';
import { formatUnits, parseUnits } from 'viem';
import { useAccount, usePublicClient } from 'wagmi';

import { CUSDC_DECIMALS, SHADOW_AMM_ABI, SHADOW_AMM_ADDRESS } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import '../styles/Panels.css';

type SwapMode = 'ethToCusdc' | 'cusdcToEth';

type Props = {
  onActionComplete: () => void;
  operatorApproved?: boolean;
  poolState?: readonly [bigint, bigint, bigint];
};

export function SwapPanel({ onActionComplete, operatorApproved, poolState }: Props) {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const signer = useEthersSigner();

  const [mode, setMode] = useState<SwapMode>('ethToCusdc');
  const [amountIn, setAmountIn] = useState('0.25');
  const [slippage, setSlippage] = useState('0.5');
  const [quote, setQuote] = useState<bigint | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const fetchQuote = async () => {
      if (!publicClient || !amountIn) {
        setQuote(null);
        return;
      }

      try {
        const parsedInput =
          mode === 'ethToCusdc'
            ? parseUnits(amountIn, 18)
            : parseUnits(amountIn, CUSDC_DECIMALS);

        if (parsedInput <= 0) {
          setQuote(null);
          return;
        }

        const amountOut = await publicClient.readContract({
          address: SHADOW_AMM_ADDRESS,
          abi: SHADOW_AMM_ABI,
          functionName: 'previewSwap',
          args: [mode === 'ethToCusdc', parsedInput],
        });

        setQuote(amountOut);
      } catch (error) {
        setQuote(null);
      }
    };

    fetchQuote();
  }, [amountIn, mode, publicClient]);

  const handleSwap = async () => {
    if (!address) {
      setStatus('Connect your wallet first');
      return;
    }

    const resolvedSigner = await signer;
    if (!resolvedSigner) {
      setStatus('No signer available');
      return;
    }

    try {
      const parsedInput =
        mode === 'ethToCusdc'
          ? parseUnits(amountIn || '0', 18)
          : parseUnits(amountIn || '0', CUSDC_DECIMALS);

      if (parsedInput <= 0n) {
        setStatus('Enter an amount above zero');
        return;
      }

      if (mode === 'cusdcToEth' && !operatorApproved) {
        setStatus('Approve the AMM as operator to swap cUSDC');
        return;
      }

      const slipBps = Math.max(0, Math.min(500, Math.floor(Number(slippage) * 100)));
      const minOut = quote ? (quote * BigInt(10000 - slipBps)) / 10000n : 0n;

      setIsSubmitting(true);
      setStatus(mode === 'ethToCusdc' ? 'Swapping ETH for cUSDC...' : 'Swapping cUSDC for ETH...');

      const amm = new Contract(SHADOW_AMM_ADDRESS, SHADOW_AMM_ABI, resolvedSigner);
      const tx =
        mode === 'ethToCusdc'
          ? await amm.swapEthForCusdc(minOut, address, { value: parsedInput })
          : await amm.swapCusdcForEth(parsedInput, minOut, address);

      await tx.wait();
      setStatus('Swap confirmed on-chain');
      onActionComplete();
    } catch (error) {
      console.error(error);
      setStatus(error instanceof Error ? error.message : 'Swap failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const flipDirection = () => {
    setMode((prev) => (prev === 'ethToCusdc' ? 'cusdcToEth' : 'ethToCusdc'));
    setQuote(null);
  };

  const formattedQuote =
    quote === null
      ? '—'
      : mode === 'ethToCusdc'
        ? `${formatUnits(quote, CUSDC_DECIMALS)} cUSDC`
        : `${formatUnits(quote, 18)} ETH`;

  const poolPrice =
    poolState && poolState[0] > 0n
      ? (Number(poolState[1]) / 1_000_000) / Number(ethers.formatEther(poolState[0]))
      : null;

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <p className="eyebrow">Swap</p>
          <h3 className="card-title">Confidential Swap Desk</h3>
        </div>
        <div className="swap-toggle" onClick={flipDirection}>
          {mode === 'ethToCusdc' ? 'ETH → cUSDC' : 'cUSDC → ETH'}
        </div>
      </div>

      {poolPrice && (
        <div className="inline-info">
          <span className="pill muted">Pool price ≈ {poolPrice.toFixed(2)} cUSDC / ETH</span>
        </div>
      )}

      <div className="form-group">
        <label>Amount In ({mode === 'ethToCusdc' ? 'ETH' : 'cUSDC'})</label>
        <input
          value={amountIn}
          onChange={(e) => setAmountIn(e.target.value)}
          className="input"
          placeholder={mode === 'ethToCusdc' ? '0.25' : '400'}
          inputMode="decimal"
        />
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>Slippage %</label>
          <input
            value={slippage}
            onChange={(e) => setSlippage(e.target.value)}
            className="input"
            inputMode="decimal"
          />
        </div>
        <div className="form-group">
          <label>Estimated Out</label>
          <div className="quote-box">{formattedQuote}</div>
        </div>
      </div>

      {mode === 'cusdcToEth' && !operatorApproved ? (
        <p className="warning">Approve the AMM as an operator to swap your cUSDC.</p>
      ) : null}

      <button className="primary" onClick={handleSwap} disabled={isSubmitting}>
        {isSubmitting ? 'Submitting...' : 'Execute Swap'}
      </button>

      {status ? <p className="status">{status}</p> : null}
    </div>
  );
}
