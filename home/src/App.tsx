import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RainbowKitProvider } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import { WagmiProvider, useAccount, useReadContract } from 'wagmi';
import { useState } from 'react';

import { BalancePanel } from './components/BalancePanel';
import { ControlPanel } from './components/ControlPanel';
import { Header } from './components/Header';
import { LiquidityPanel } from './components/LiquidityPanel';
import { StatsPanel } from './components/StatsPanel';
import { SwapPanel } from './components/SwapPanel';
import { config as wagmiConfig } from './config/wagmi';
import { CUSDC_ABI, CUSDC_ADDRESS, SHADOW_AMM_ABI, SHADOW_AMM_ADDRESS } from './config/contracts';
import './App.css';

const queryClient = new QueryClient();

function Shell() {
  const { address } = useAccount();
  const [decrypted, setDecrypted] = useState<Partial<Record<'cusdc' | 'lp' | 'ethInput' | 'cusdcInput', bigint>>>({});

  const poolQuery = useReadContract({
    address: SHADOW_AMM_ADDRESS,
    abi: SHADOW_AMM_ABI,
    functionName: 'getPoolState',
  });

  const balancesQuery = useReadContract({
    address: SHADOW_AMM_ADDRESS,
    abi: SHADOW_AMM_ABI,
    functionName: 'getEncryptedBalances',
    args: address ? [address] : undefined,
    query: { enabled: !!address },
  });

  const operatorQuery = useReadContract({
    address: CUSDC_ADDRESS,
    abi: CUSDC_ABI,
    functionName: 'isOperator',
    args: address ? [address, SHADOW_AMM_ADDRESS] : undefined,
    query: { enabled: !!address },
  });

  const refreshAll = () => {
    poolQuery.refetch?.();
    balancesQuery.refetch?.();
    operatorQuery.refetch?.();
  };

  const lpBalance = decrypted.lp;

  return (
    <div className="page">
      <Header />

      <div className="grid">
        <div className="column">
          <SwapPanel
            onActionComplete={refreshAll}
            operatorApproved={Boolean(operatorQuery.data)}
            poolState={poolQuery.data as readonly [bigint, bigint, bigint] | undefined}
          />
          <LiquidityPanel
            address={address}
            operatorApproved={Boolean(operatorQuery.data)}
            poolState={poolQuery.data as readonly [bigint, bigint, bigint] | undefined}
            lpBalance={lpBalance}
            onActionComplete={refreshAll}
          />
        </div>
        <div className="column">
          <BalancePanel
            encryptedBalances={balancesQuery.data as readonly [string, string, string, string] | undefined}
            onDecrypt={setDecrypted}
            operatorApproved={Boolean(operatorQuery.data)}
          />
          <ControlPanel onActionComplete={refreshAll} operatorApproved={Boolean(operatorQuery.data)} />
        </div>
      </div>

      <StatsPanel poolState={poolQuery.data as readonly [bigint, bigint, bigint] | undefined} />
    </div>
  );
}

function App() {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider locale="en">
          <Shell />
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

export default App;
