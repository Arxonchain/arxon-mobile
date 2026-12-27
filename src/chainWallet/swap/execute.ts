import { Buffer } from 'buffer';
import { Keypair, Transaction, VersionedTransaction } from '@solana/web3.js';
import { createPublicClient, encodeFunctionData, http, type Address, type Hex } from 'viem';
import { bitcoinSigner, solanaSigner } from '../altChains';
import { ETHEREUM, ETHEREUM_RPC, ETHEREUM_RPC_TIMEOUT_MS, USDT_ETH } from '../networks';
import { ethereumWalletClient } from '../ethereum';
import { resolveAccount } from '../keys';
import { autoLockDue, currentPassword, sessionStore } from '../session';
import { assertSwapIntent, quoteExpired, type LifiQuote } from './lifi';
import { destAddressFor, sameWalletAddress, type SwapToken } from './tokens';

const ERC20_APPROVE_ABI = [
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
] as const;

const ERC20_ALLOWANCE_ABI = [
  {
    name: 'allowance',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ type: 'uint256' }],
  },
] as const;

function toBigInt(value?: string) {
  if (!value || value === '0x' || value === '0x0') return 0n;
  return BigInt(value);
}

function hexBytes(raw: string) {
  const hex = raw.trim().replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2) throw new Error('Swap payload was not valid hex.');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function b64Bytes(raw: string) {
  const bin = atob(raw);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function checkSession(index: number, quote: LifiQuote) {
  if (!currentPassword() || autoLockDue() || sessionStore.accountIndex() !== index)
    throw new Error('Wallet locked or account changed. Review the swap again.');
  if (quoteExpired(quote)) throw new Error('Quote expired. Review a fresh rate and check any pending approvals.');
}

export async function executeQuote(input: {
  amount: string;
  quote: LifiQuote;
  from: SwapToken;
  to: SwapToken;
  mnemonic: string;
  accountIndex: number;
  addrs: { eth?: string | null; sol?: string | null; btc?: string | null };
}): Promise<{ hash: string; tool?: string }> {
  checkSession(input.accountIndex, input.quote);
  assertSwapIntent(input.quote, input);
  const fromAddress = destAddressFor(input.from, input.addrs);
  const toAddress = destAddressFor(input.to, input.addrs);
  if (!fromAddress || !toAddress) throw new Error('Wallet addresses are not ready.');
  if (!sameWalletAddress(input.quote.action.fromAddress, fromAddress) || !sameWalletAddress(input.quote.action.toAddress, toAddress)) {
    throw new Error('Quote no longer matches this wallet. Nothing was sent.');
  }
  const req = input.quote.transactionRequest;
  if (!req) throw new Error('This route has no signable transaction.');

  if (input.from.chain === 'ethereum') {
    const hash = await sendEvm(input.mnemonic, input.accountIndex, input.quote, fromAddress as Address);
    return { hash, tool: input.quote.tool };
  }
  if (input.from.chain === 'solana') {
    const hash = await sendSol(input.mnemonic, input.accountIndex, req.data || '', input.quote);
    return { hash, tool: input.quote.tool };
  }
  if (input.from.chain === 'bitcoin') {
    const hash = await sendBtc(input.mnemonic, input.accountIndex, req.data || '', input.quote);
    return { hash, tool: input.quote.tool };
  }
  throw new Error('Unsupported source chain.');
}

async function sendEvm(mnemonic: string, index: number, quote: LifiQuote, owner: Address) {
  const req = quote.transactionRequest!;
  if (!req.to) throw new Error('Swap destination contract is missing.');
  const client = ethereumWalletClient(mnemonic, ETHEREUM_RPC, index);
  const account = resolveAccount(mnemonic, index);
  if (account.address.toLowerCase() !== owner.toLowerCase()) {
    throw new Error('Ethereum signer does not match this account.');
  }
  const spender = quote.estimate.approvalAddress;
  const token = quote.action.fromToken.address;
  if (spender && token && token !== '0x0000000000000000000000000000000000000000') {
    await ensureAllowance(mnemonic, index, token as Address, spender as Address, BigInt(quote.action.fromAmount), quote);
  }
  checkSession(index, quote);
  const hash = await client.sendTransaction({
    account,
    to: req.to as Address,
    data: (req.data || '0x') as Hex,
    value: toBigInt(req.value),
    gas: req.gasLimit ? toBigInt(req.gasLimit) : undefined,
  });
  return hash;
}

async function ensureAllowance(mnemonic: string, index: number, token: Address, spender: Address, amount: bigint, quote: LifiQuote) {
  const publicClient = createPublicClient({
    chain: ETHEREUM,
    transport: http(ETHEREUM_RPC, { timeout: ETHEREUM_RPC_TIMEOUT_MS, retryCount: 0 }),
  });
  const owner = resolveAccount(mnemonic, index).address;
  const readAllowance = () => publicClient.readContract({
    address: token,
    abi: ERC20_ALLOWANCE_ABI,
    functionName: 'allowance',
    args: [owner, spender],
  });
  const confirm = async (hash: Hex) => {
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 }).catch(() => {
      throw new Error('Approval submitted. Check its status before retrying.');
    });
    if (receipt.status !== 'success') throw new Error('Approval reverted. Swap stopped.');
  };
  const allowance = await readAllowance();
  if (allowance >= amount) return;
  const wallet = ethereumWalletClient(mnemonic, ETHEREUM_RPC, index);
  if (token.toLowerCase() === USDT_ETH.toLowerCase() && allowance > 0n) {
    checkSession(index, quote);
    await confirm(await wallet.writeContract({
      address: token,
      abi: ERC20_APPROVE_ABI,
      functionName: 'approve',
      args: [spender, 0n],
    }));
  }
  const data = encodeFunctionData({
    abi: ERC20_APPROVE_ABI,
    functionName: 'approve',
    args: [spender, amount],
  });
  checkSession(index, quote);
  await confirm(await wallet.sendTransaction({ to: token, data }));
  if (await readAllowance() < amount) throw new Error('Token allowance is insufficient. Swap stopped.');
}

async function sendSol(mnemonic: string, index: number, data: string, quote: LifiQuote) {
  const { Connection, Keypair } = await import('@solana/web3.js');
  const signer = await solanaSigner(mnemonic, index);
  if (signer.address !== quote.action.fromAddress) throw new Error('Solana signer does not match this account.');
  const kp = Keypair.fromSeed(signer.secret);
  const raw = data.includes('{') ? Uint8Array.from([]) : data.startsWith('0x') ? hexBytes(data) : b64Bytes(data);
  if (!raw.length) throw new Error('Solana swap payload was empty.');
  const conn = new Connection('https://solana-rpc.publicnode.com', { commitment: 'confirmed' });
  checkSession(index, quote);
  return conn.sendRawTransaction(signSolTx(raw, kp), { skipPreflight: false });
}

function signSolTx(raw: Uint8Array, kp: Keypair) {
  try {
    const vtx = VersionedTransaction.deserialize(raw);
    vtx.sign([kp]);
    return vtx.serialize();
  } catch (versionedErr) {
    try {
      const tx = Transaction.from(raw);
      tx.partialSign(kp);
      return tx.serialize();
    } catch {
      throw versionedErr instanceof Error ? versionedErr : new Error('Could not sign this Solana swap.');
    }
  }
}

async function sendBtc(mnemonic: string, index: number, data: string, quote: LifiQuote) {
  if (!data) throw new Error('Bitcoin swap payload was empty.');
  const signer = await bitcoinSigner(mnemonic, index);
  if (signer.address !== quote.action.fromAddress) throw new Error('Bitcoin signer does not match this account.');
  const btc = await import('@scure/btc-signer');
  const raw = data.startsWith('cHNidP') ? b64Bytes(data) : hexBytes(data.startsWith('0x') ? data : data);
  const tx = btc.Transaction.fromPSBT(raw);
  checkSession(index, quote);
  tx.sign(signer.privateKey);
  tx.finalize();
  const hex = tx.hex;
  const { bitcoinBroadcast } = await import('../bitcoinSend');
  checkSession(index, quote);
  return bitcoinBroadcast(hex);
}

