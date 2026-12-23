import { LiveHead, LiveScroll } from './LiveScroll';
import { SUPPORT_EMAIL } from './openExternal';

const privacySections = [
  ['Wallet data', 'The wallet uses your device to manage accounts, keys and preferences. Keep the recovery phrase private. Anyone with it can control the wallet. Do not include it in support requests.'],
  ['Network activity', 'To show balances and broadcast transactions, the app contacts network providers. They can receive your IP address, public addresses and requests. Public transactions can be visible indefinitely. Shielded payments can still expose fees, timing and other network data.'],
  ['Prices and quotes', 'Price and swap providers receive requests for assets, timeframes or trade details. Check the provider and quote before continuing.'],
  ['Explore and connected apps', 'Sites may use cookies. Regular browsing can save recent sites on this device. Incognito uses separate site storage and does not hide your activity from sites or network providers. Connecting a dApp can share your address and network with it.'],
  ['Your choices', 'Manage connected apps in Privacy. Clear recent sites in Explore settings. Disconnecting a site does not reverse transactions or revoke on-chain permissions. Contact support for questions about data associated with your requests.'],
];
const termsSections = [
  ['Wallet access', 'You are responsible for your device, password and recovery phrase. Arxon cannot recover a lost phrase for you. Use the wallet only for accounts and assets you are authorized to manage.'],
  ['Payments', 'Verify the asset, network, recipient, amount and fees before approval. Network fees can apply even when a transaction fails. A confirmed blockchain transfer may be irreversible.'],
  ['Testnet and mining', 'Testnet assets are for testing only and have no monetary value. Mining points are separate from wallet assets. Mining has its own terms.'],
  ['Third parties', 'Explorers, connected apps and swap providers operate independently. Check each request and the provider’s terms. Market prices are estimates and can change before execution.'],
  ['Using Arxon', 'Use the wallet lawfully. Do not impersonate others or interfere with the service. Network congestion or outages can delay transfers and balance updates.'],
];
export function WalletDocument({ privacy, back }: { privacy: boolean; back: () => void }) {
  return <LiveScroll>
    <LiveHead title={privacy ? 'Wallet privacy policy' : 'Wallet terms of service'} onBack={back} />
    <p style={{color:'#accafe',fontSize:12,marginTop:20}}>Arxon Wallet · 23 December 2026</p>
    {(privacy ? privacySections : termsSections).map(([name,text]) =>
      <section key={name} style={{marginTop:22}}>
        <h2 style={{fontSize:17,fontWeight:650}}>{name}</h2>
        <p style={{fontSize:14,lineHeight:1.6,color:'#bcc9dd',marginTop:6}}>{text}</p>
      </section>)}
    <p style={{margin:'24px 0 60px',color:'#accafe'}}>{SUPPORT_EMAIL}</p>
  </LiveScroll>;
}
