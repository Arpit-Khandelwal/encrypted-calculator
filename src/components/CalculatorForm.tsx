'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useWallet } from '@solana/wallet-adapter-react';
// Dynamically import WalletMultiButton to avoid hydration errors
const WalletMultiButton = dynamic(
  () => import('@solana/wallet-adapter-react-ui').then((mod) => mod.WalletMultiButton),
  { ssr: false }
);

import { useArciumProvider, useComputationResult } from 'arcium-frontend-sdk/react';
import { executeEncryptedCall } from 'arcium-frontend-sdk';
import ProgressSteps from './ProgressSteps';

const PROGRAM_ID = process.env.NEXT_PUBLIC_MXE_PROGRAM_ID || 'YourProgramId';
// Default devnet cluster offset if not provided
const CLUSTER_OFFSET = process.env.NEXT_PUBLIC_ARCIUM_CLUSTER_OFFSET 
  ? Number(process.env.NEXT_PUBLIC_ARCIUM_CLUSTER_OFFSET) 
  : 768109697;

export default function CalculatorForm() {
  const { connected } = useWallet();
  const { provider, isReady: providerReady } = useArciumProvider();
  
  const [inputs, setInputs] = useState<[string, string]>(['0', '0']);
  const [operation, setOperation] = useState('add');
  const [status, setStatus] = useState<string>('idle');
  const [resultOffset, setResultOffset] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  // Polling hook
  const { result, isPolling, error: pollError } = useComputationResult(
    resultOffset,
    CLUSTER_OFFSET,
    !!resultOffset // autoStart only if we have an offset
  );

  const addLog = (msg: string) => setLogs(prev => [...prev, `${new Date().toLocaleTimeString()}: ${msg}`]);

  useEffect(() => {
    if (pollError) {
      addLog(`Polling Error: ${pollError.message}`);
      setStatus('error');
    }
  }, [pollError]);

  useEffect(() => {
    if (result !== undefined && result !== null) {
      addLog(`Result received: ${result.toString()}`);
      setStatus('completed');
    }
  }, [result]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connected) {
      addLog('Error: Wallet not connected');
      return;
    }
    if (!providerReady || !provider) {
      addLog('Error: Arcium provider not ready');
      return;
    }

    try {
      setStatus('encrypting');
      addLog('Starting secure computation...');
      setResultOffset(null);

      let compDefName = 'add_together';
      if (operation === 'sub') compDefName = 'subtract_together';
      if (operation === 'mul') compDefName = 'multiply_together';

      const val1 = BigInt(inputs[0]);
      const val2 = BigInt(inputs[1]);

      addLog(`Inputs: ${val1}, ${val2} (will be encrypted)`);
      addLog(`Operation: ${operation} -> ${compDefName}`);

      setStatus('submitting');
      
      // executeEncryptedCall handles fetching the MXE key, encrypting values, and building/sending the transaction
      const txResult = await executeEncryptedCall({
        provider,
        programId: PROGRAM_ID,
        compDefOffset: compDefName, 
        values: [val1, val2],
        computeBudget: {
          cuPriceMicro: 1000,
          cuLimit: 1_400_000,
        },
      });

      addLog(`Transaction sent!`);
      addLog(`Signature: ${txResult.signature.slice(0, 8)}...`);
      addLog(`Computation Offset: ${txResult.computationOffset.toString()}`);
      
      setResultOffset(txResult.computationOffset.toString());
      setStatus('computing');

    } catch (err: any) {
      console.error(err);
      addLog(`Error: ${err.message || 'Unknown error'}`);
      setStatus('error');
    }
  };

  const steps = ['Encrypt Inputs', 'Submit Tx', 'Cluster Compute', 'Decrypt Result'];
  let currentStep = 0;
  if (status === 'encrypting') currentStep = 0;
  else if (status === 'submitting') currentStep = 1;
  else if (status === 'computing') currentStep = 2;
  else if (status === 'completed') currentStep = 3;
  else if (status === 'idle') currentStep = -1;
  
  return (
    <div className="max-w-2xl mx-auto p-6 bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Encrypted Calculator</h2>
        <WalletMultiButton />
      </div>

      {!connected ? (
        <div className="text-center py-10 text-gray-500">
          <p>Connect your wallet to perform secure computations.</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">Number A</label>
              <input 
                type="number" 
                value={inputs[0]}
                onChange={(e) => setInputs([e.target.value, inputs[1]])}
                className="w-full p-3 border rounded-lg dark:bg-gray-700 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">Number B</label>
              <input 
                type="number" 
                value={inputs[1]}
                onChange={(e) => setInputs([inputs[0], e.target.value])}
                className="w-full p-3 border rounded-lg dark:bg-gray-700 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">Operation</label>
            <select 
              value={operation}
              onChange={(e) => setOperation(e.target.value)}
              className="w-full p-3 border rounded-lg dark:bg-gray-700 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="add">Add (+)</option>
              <option value="sub">Subtract (-)</option>
              <option value="mul">Multiply (*)</option>
            </select>
          </div>

          {status !== 'idle' && (
             <ProgressSteps 
               currentStep={currentStep} 
               steps={steps} 
               status={status === 'error' ? 'error' : status === 'completed' ? 'success' : 'processing'} 
             />
          )}

          <button 
            type="submit" 
            disabled={status === 'encrypting' || status === 'submitting' || status === 'computing'}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center"
          >
            {status === 'idle' && 'Calculate Securely'}
            {(status === 'encrypting' || status === 'submitting' || status === 'computing') && 'Processing...'}
            {status === 'completed' && 'Calculate Again'}
            {status === 'error' && 'Retry'}
          </button>

          {result !== undefined && result !== null && (
            <div className="mt-6 p-6 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-lg text-center animate-fade-in">
              <p className="text-sm text-green-800 dark:text-green-200 mb-1">Decrypted Result</p>
              <p className="text-4xl font-mono font-bold text-green-900 dark:text-green-100">{result.toString()}</p>
            </div>
          )}

          <div className="mt-6 p-4 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs h-40 overflow-y-auto font-mono">
            <div className="font-semibold text-gray-500 mb-2 border-b border-gray-200 dark:border-gray-700 pb-1">Activity Log</div>
            {logs.length === 0 ? (
              <span className="text-gray-400 italic">Ready...</span>
            ) : (
              logs.map((log, i) => (
                <div key={i} className="py-0.5 text-gray-700 dark:text-gray-300">{log}</div>
              ))
            )}
          </div>
        </form>
      )}
    </div>
  );
}
