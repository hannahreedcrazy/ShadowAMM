import { useState } from 'react';
import { formatUnits } from 'viem';
import { useAccount, useBalance } from 'wagmi';

import { CUSDC_ADDRESS, CUSDC_DECIMALS, SHADOW_AMM_ADDRESS } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import '../styles/Panels.css';

const zeroHash = '0x0000000000000000000000000000000000000000000000000000000000000000';

type Props = {
  encryptedBalances?: readonly [string, string, string, string];
  onDecrypt: (values: Partial<Record<'cusdc' | 'lp' | 'ethInput' | 'cusdcInput', bigint>>) => void;
  operatorApproved?: boolean;
};

export function BalancePanel({ encryptedBalances, onDecrypt, operatorApproved }: Props) {
  const { address } = useAccount();
  const { data: ethBalance } = useBalance({ address, query: { enabled: !!address } });
  const signer = useEthersSigner();
  const { instance, isLoading } = useZamaInstance();

  const [decrypted, setDecrypted] = useState<Partial<Record<'cusdc' | 'lp' | 'ethInput' | 'cusdcInput', bigint>>>(
    {},
  );
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [status, setStatus] = useState('');

  const decrypt = async () => {
    if (!address || !instance || !encryptedBalances) {
      setStatus('Missing wallet, balances, or relayer');
      return;
    }

    const signerPromise = await signer;
    if (!signerPromise) {
      setStatus('No signer available');
      return;
    }

    const handleContractPairs = [
      { handle: encryptedBalances[0], contractAddress: CUSDC_ADDRESS, key: 'cusdc' as const },
      { handle: encryptedBalances[1], contractAddress: SHADOW_AMM_ADDRESS, key: 'lp' as const },
      { handle: encryptedBalances[2], contractAddress: SHADOW_AMM_ADDRESS, key: 'ethInput' as const },
      { handle: encryptedBalances[3], contractAddress: SHADOW_AMM_ADDRESS, key: 'cusdcInput' as const },
    ].filter((item) => item.handle && item.handle !== zeroHash);

    if (!handleContractPairs.length) {
      setStatus('No encrypted balances to decrypt yet');
      return;
    }

    try {
      setIsDecrypting(true);
      setStatus('Preparing decryption request...');

      const keypair = instance.generateKeypair();
      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '10';
      const contractAddresses = Array.from(new Set(handleContractPairs.map((item) => item.contractAddress)));
      const eip712 = instance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);

      const signature = await signerPromise.signTypedData(
        eip712.domain,
        {
          UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification,
        },
        eip712.message,
      );

      const decryptedResult = await instance.userDecrypt(
        handleContractPairs.map((item) => ({ handle: item.handle, contractAddress: item.contractAddress })),
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays,
      );

      const mapped: Partial<Record<'cusdc' | 'lp' | 'ethInput' | 'cusdcInput', bigint>> = {};
      handleContractPairs.forEach((item) => {
        const value = decryptedResult[item.handle] || '0';
        mapped[item.key] = BigInt(value);
      });

      setDecrypted(mapped);
      onDecrypt(mapped);
      setStatus('Decrypted with your keypair');
    } catch (error) {
      console.error(error);
      setStatus(error instanceof Error ? error.message : 'Decryption failed');
    } finally {
      setIsDecrypting(false);
    }
  };

  const formattedCusdc = decrypted.cusdc !== undefined ? formatUnits(decrypted.cusdc, CUSDC_DECIMALS) : 'Encrypted';
  const formattedLp = decrypted.lp !== undefined ? decrypted.lp.toString() : 'Encrypted';
  const formattedEthInput = decrypted.ethInput !== undefined ? formatUnits(decrypted.ethInput, 18) : 'Encrypted';
  const formattedCusdcInput =
    decrypted.cusdcInput !== undefined ? formatUnits(decrypted.cusdcInput, CUSDC_DECIMALS) : 'Encrypted';

  const encryptedLabel = (value?: string) =>
    value && value !== zeroHash ? `${value.slice(0, 8)}...${value.slice(-6)}` : 'Not available yet';

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <p className="eyebrow">Balances</p>
          <h3 className="card-title">Encrypted wallet overview</h3>
        </div>
        <div className={`pill ${operatorApproved ? '' : 'muted'}`}>
          Operator {operatorApproved ? 'enabled' : 'not granted'}
        </div>
      </div>

      <div className="balance-grid">
        <div className="balance-item">
          <p className="label">ETH</p>
          <h4>{ethBalance ? ethBalance.formatted.slice(0, 10) : '—'}</h4>
          <p className="muted small">{ethBalance ? ethBalance.symbol : ''}</p>
        </div>

        <div className="balance-item">
          <p className="label">cUSDC (encrypted)</p>
          <h4>{formattedCusdc}</h4>
          <p className="muted small">{encryptedLabel(encryptedBalances?.[0] as string)}</p>
        </div>

        <div className="balance-item">
          <p className="label">LP tokens</p>
          <h4>{formattedLp}</h4>
          <p className="muted small">{encryptedLabel(encryptedBalances?.[1] as string)}</p>
        </div>

        <div className="balance-item">
          <p className="label">Eth supplied</p>
          <h4>{formattedEthInput}</h4>
          <p className="muted small">{encryptedLabel(encryptedBalances?.[2] as string)}</p>
        </div>

        <div className="balance-item">
          <p className="label">cUSDC supplied</p>
          <h4>{formattedCusdcInput}</h4>
          <p className="muted small">{encryptedLabel(encryptedBalances?.[3] as string)}</p>
        </div>
      </div>

      <button className="secondary" onClick={decrypt} disabled={isDecrypting || isLoading}>
        {isDecrypting ? 'Decrypting...' : 'Decrypt with Zama'}
      </button>

      {status ? <p className="status">{status}</p> : null}
    </div>
  );
}
