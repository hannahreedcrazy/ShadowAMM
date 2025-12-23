import { useEffect, useMemo, useState } from 'react';
import { Contract, ethers } from 'ethers';
import { formatUnits, parseUnits } from 'viem';
import { usePublicClient } from 'wagmi';

import { CUSDC_DECIMALS, SHADOW_AMM_ABI, SHADOW_AMM_ADDRESS } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import '../styles/Panels.css';

type Props = {
  address?: string;
  operatorApproved?: boolean;
  poolState?: readonly [bigint, bigint, bigint];
  lpBalance?: bigint;
  onActionComplete: () => void;
};

export function LiquidityPanel({ address, operatorApproved, poolState, lpBalance, onActionComplete }: Props) {
  const signer = useEthersSigner();
  const publicClient = usePublicClient();

  const [ethAmount, setEthAmount] = useState('1');
  const [cusdcAmount, setCusdcAmount] = useState('2000');
  const [lpToBurn, setLpToBurn] = useState('');
  const [lpQuote, setLpQuote] = useState<bigint | null>(null);
  const [status, setStatus] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const poolInfo = poolState ?? [0n, 0n, 0n];

  useEffect(() => {
    const fetchQuote = async () => {
      if (!publicClient || !ethAmount || !cusdcAmount) {
        setLpQuote(null);
        return;
      }

      try {
        const parsedEth = parseUnits(ethAmount || '0', 18);
        const parsedCusdc = parseUnits(cusdcAmount || '0', CUSDC_DECIMALS);
        if (parsedEth <= 0 || parsedCusdc <= 0) {
          setLpQuote(null);
          return;
        }

        const minted = await publicClient.readContract({
          address: SHADOW_AMM_ADDRESS,
          abi: SHADOW_AMM_ABI,
          functionName: 'previewAddLiquidity',
          args: [parsedEth, parsedCusdc],
        });
        setLpQuote(minted);
      } catch (error) {
        setLpQuote(null);
      }
    };

    fetchQuote();
  }, [cusdcAmount, ethAmount, publicClient]);

  const handleAdd = async () => {
    if (!address) {
      setStatus('Connect your wallet to add liquidity');
      return;
    }
    const resolvedSigner = await signer;
    if (!resolvedSigner) {
      setStatus('No signer available');
      return;
    }
    if (!operatorApproved) {
      setStatus('Approve the AMM as operator to deposit cUSDC');
      return;
    }

    try {
      const parsedEth = parseUnits(ethAmount || '0', 18);
      const parsedCusdc = parseUnits(cusdcAmount || '0', CUSDC_DECIMALS);
      if (parsedEth <= 0 || parsedCusdc <= 0) {
        setStatus('Amounts must be above zero');
        return;
      }

      setIsSubmitting(true);
      setStatus('Locking liquidity...');

      const amm = new Contract(SHADOW_AMM_ADDRESS, SHADOW_AMM_ABI, resolvedSigner);
      const tx = await amm.addLiquidity(parsedCusdc, { value: parsedEth });
      await tx.wait();

      setStatus('Liquidity added');
      onActionComplete();
    } catch (error) {
      console.error(error);
      setStatus(error instanceof Error ? error.message : 'Add liquidity failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemove = async () => {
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
      const parsedLp = lpToBurn ? BigInt(lpToBurn) : 0n;
      if (parsedLp <= 0n) {
        setStatus('Enter LP amount to remove');
        return;
      }

      setIsSubmitting(true);
      setStatus('Burning liquidity...');

      const amm = new Contract(SHADOW_AMM_ADDRESS, SHADOW_AMM_ABI, resolvedSigner);
      const tx = await amm.removeLiquidity(parsedLp, 0, 0);
      await tx.wait();

      setStatus('Liquidity removed');
      onActionComplete();
    } catch (error) {
      console.error(error);
      setStatus(error instanceof Error ? error.message : 'Remove liquidity failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const removalPreview = useMemo(() => {
    if (!poolState || !lpToBurn) return null;
    const burn = BigInt(lpToBurn || '0');
    if (burn === 0n || poolState[2] === 0n) return null;
    const ethOut = (burn * poolState[0]) / poolState[2];
    const cusdcOut = (burn * poolState[1]) / poolState[2];
    return {
      eth: ethers.formatEther(ethOut),
      cusdc: formatUnits(cusdcOut, CUSDC_DECIMALS),
    };
  }, [lpToBurn, poolState]);

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <p className="eyebrow">Liquidity</p>
          <h3 className="card-title">Provide & withdraw</h3>
        </div>
        <div className="pill muted">
          Pool size: {formatUnits(poolInfo[0], 18)} ETH / {formatUnits(poolInfo[1], CUSDC_DECIMALS)} cUSDC
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>ETH amount</label>
          <input className="input" value={ethAmount} onChange={(e) => setEthAmount(e.target.value)} />
        </div>
        <div className="form-group">
          <label>cUSDC amount</label>
          <input className="input" value={cusdcAmount} onChange={(e) => setCusdcAmount(e.target.value)} />
        </div>
      </div>

      {lpQuote ? (
        <div className="quote-box">
          Estimated LP tokens: {lpQuote.toString()} {poolInfo[2] === 0n ? '(bootstrap)' : ''}
        </div>
      ) : (
        <div className="quote-box muted">Enter amounts to preview LP tokens</div>
      )}

      {!operatorApproved ? <p className="warning">Operator approval is required to deposit cUSDC.</p> : null}

      <button className="primary" onClick={handleAdd} disabled={isSubmitting}>
        {isSubmitting ? 'Submitting...' : 'Add liquidity'}
      </button>

      <div className="divider" />

      <div className="form-row">
        <div className="form-group">
          <label>LP to burn</label>
          <input className="input" value={lpToBurn} onChange={(e) => setLpToBurn(e.target.value)} />
        </div>
        <button
          className="ghost"
          type="button"
          onClick={() => setLpToBurn(lpBalance ? lpBalance.toString() : '')}
        >
          Use max
        </button>
      </div>

      {removalPreview ? (
        <div className="quote-box">
          Receives ≈ {removalPreview.eth} ETH / {removalPreview.cusdc} cUSDC
        </div>
      ) : (
        <div className="quote-box muted">Enter LP to see withdrawal preview</div>
      )}

      <button className="secondary" onClick={handleRemove} disabled={isSubmitting}>
        {isSubmitting ? 'Submitting...' : 'Remove liquidity'}
      </button>

      {status ? <p className="status">{status}</p> : null}
    </div>
  );
}
