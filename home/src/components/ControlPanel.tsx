import { useState } from 'react';
import { Contract, ethers } from 'ethers';
import { useAccount } from 'wagmi';

import { CUSDC_ABI, CUSDC_ADDRESS, CUSDC_DECIMALS, SHADOW_AMM_ADDRESS } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import '../styles/Panels.css';

type Props = {
  onActionComplete: () => void;
  operatorApproved?: boolean;
};

export function ControlPanel({ onActionComplete, operatorApproved }: Props) {
  const { address } = useAccount();
  const signer = useEthersSigner();
  const [isWorking, setIsWorking] = useState(false);
  const [status, setStatus] = useState('');

  const mint = async () => {
    const resolvedSigner = await signer;
    if (!address || !resolvedSigner) {
      setStatus('Connect your wallet first');
      return;
    }

    try {
      setIsWorking(true);
      setStatus('Minting 5,000 cUSDC...');
      const cusdc = new Contract(CUSDC_ADDRESS, CUSDC_ABI, resolvedSigner);
      const amount = ethers.parseUnits('5000', CUSDC_DECIMALS);
      const tx = await cusdc.mint(address, amount);
      await tx.wait();
      setStatus('cUSDC minted');
      onActionComplete();
    } catch (error) {
      console.error(error);
      setStatus(error instanceof Error ? error.message : 'Mint failed');
    } finally {
      setIsWorking(false);
    }
  };

  const approve = async () => {
    const resolvedSigner = await signer;
    if (!address || !resolvedSigner) {
      setStatus('Connect your wallet first');
      return;
    }

    try {
      setIsWorking(true);
      setStatus('Setting operator window...');
      const cusdc = new Contract(CUSDC_ADDRESS, CUSDC_ABI, resolvedSigner);
      const expiry = BigInt(Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30); // 30 days
      const tx = await cusdc.setOperator(SHADOW_AMM_ADDRESS, expiry);
      await tx.wait();
      setStatus('Operator approved');
      onActionComplete();
    } catch (error) {
      console.error(error);
      setStatus(error instanceof Error ? error.message : 'Approval failed');
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <p className="eyebrow">Utilities</p>
          <h3 className="card-title">Get started quickly</h3>
        </div>
        <div className={`pill ${operatorApproved ? '' : 'muted'}`}>
          {operatorApproved ? 'Operator set' : 'Operator needed'}
        </div>
      </div>

      <div className="actions">
        <button className="secondary" onClick={mint} disabled={isWorking}>
          Mint 5,000 cUSDC
        </button>
        <button className="primary" onClick={approve} disabled={isWorking}>
          Approve AMM as operator
        </button>
      </div>

      {status ? <p className="status">{status}</p> : null}
    </div>
  );
}
