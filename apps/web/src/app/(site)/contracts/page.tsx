import type { Metadata } from "next";
import { ExternalLink, FileCode2, Wallet } from "lucide-react";
import { Poster } from "@/components/app/poster";
import { TokenMark } from "@/components/app/token-mark";
import { explorerAddressUrl, STOCK_TOKENS, USDG_ADDRESS } from "@/lib/chain";
import { TAOJIA_CONTRACTS, TREASURY, type Deployment } from "@/lib/deployments";

export const metadata: Metadata = { title: "Contracts" };

function ScanLink({ address, label }: { address: string; label: string }) {
  const url = explorerAddressUrl(address);
  if (!url) return null;
  return (
    <a className="tj-btn" href={url} target="_blank" rel="noopener noreferrer">
      <ExternalLink size={15} aria-hidden /> {label}
    </a>
  );
}

function Row({
  name,
  role,
  address,
  mark,
  feed,
}: Deployment & { mark: React.ReactNode; feed?: `0x${string}` | null }) {
  return (
    <li className="tj-contract">
      {mark}
      <div className="tj-contract-copy">
        <b>{name}</b>
        <small>{role}</small>
        <code>{address}</code>
      </div>
      <div className="tj-contract-links">
        <ScanLink address={address} label="Blockscout" />
        {feed && <ScanLink address={feed} label="Price feed" />}
      </div>
    </li>
  );
}

export default function ContractsPage() {
  return (
    <div className="tj-page">
      <Poster
        tone="lilac"
        glyph="合约"
        icon={FileCode2}
        kicker="Robinhood Chain 4663"
        title="Contracts"
        lede="Every address Taojia touches. Open any of them on Blockscout and check it yourself."
      />

      <h2 className="tj-contract-head">Taojia</h2>
      <ul className="tj-tape">
        {TAOJIA_CONTRACTS.map((c) => (
          <Row key={c.address} {...c} mark={<FileCode2 size={26} aria-hidden />} />
        ))}
        <Row {...TREASURY} mark={<Wallet size={26} aria-hidden />} />
      </ul>

      <h2 className="tj-contract-head">Tokens traded</h2>
      <p className="tj-contract-note">Issued by their own teams, not deployed by Taojia.</p>
      <ul className="tj-tape">
        <Row
          name="USDG"
          role="The dollar every deal is paid in."
          address={USDG_ADDRESS}
          mark={<TokenMark ticker="USDG" size={36} />}
        />
        {STOCK_TOKENS.map((t) => (
          <Row
            key={t.address}
            name={t.ticker}
            role="Stock Token"
            address={t.address}
            feed={t.feed}
            mark={<TokenMark ticker={t.ticker} size={36} />}
          />
        ))}
      </ul>
    </div>
  );
}
