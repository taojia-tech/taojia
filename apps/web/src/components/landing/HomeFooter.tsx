"use client";

import { STOCK_TOKENS } from "@/lib/chain";
import { TokenMark } from "@/components/app/token-mark";
import { XLogoIcon } from "./TaojiaWordmark";

/** Horizontal pill strip displaying all supported Stock Tokens inside the scene HUD. */
export function LandingTokenStrip({ interactive = false, size = 26 }: { interactive?: boolean; size?: number }) {
  return (
    <div className="tj-landing-tokens" aria-label="Supported stock tokens">
      {STOCK_TOKENS.map(({ ticker }) =>
        interactive ? (
          <a
            key={ticker}
            href={`/mandates/new?ticker=${encodeURIComponent(ticker)}`}
            className="tj-landing-token"
            title={ticker}
          >
            <TokenMark ticker={ticker} size={size} />
            <span>{ticker}</span>
          </a>
        ) : (
          <span key={ticker} className="tj-landing-token">
            <TokenMark ticker={ticker} size={size} />
            <span>{ticker}</span>
          </span>
        ),
      )}
    </div>
  );
}

/** Weightless frosted-mist landing footer blended directly over the 3D sphere finale. */
export function HomeFooter() {
  return (
    <footer className="tj-footer" aria-label="Taojia footer">
      <span className="tj-footer-glyph" aria-hidden="true">
        討価
      </span>
      <div className="tj-footer-inner">
        <div className="tj-footer-head">
          <p className="tj-footer-jp" lang="ja">
            誰にも手の内を見せず、AIが約定まで導く。
          </p>
          <h2 className="tj-footer-title">Let AI trade without showing your hand</h2>
        </div>

        <a href="/mandates/new" className="tj-footer-orb" aria-label="Open a Mandate">
          <span className="tj-footer-orb-ring" aria-hidden="true" />
          <span className="tj-footer-orb-core">
            <span className="tj-footer-orb-jp" aria-hidden="true">
              指値注文
            </span>
            <span className="tj-footer-orb-label">
              Open
              <br />
              Mandate
            </span>
            <svg
              className="tj-footer-orb-arrow"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4.5 11.5L11.5 4.5" />
              <path d="M6 4.5H11.5V10" />
            </svg>
          </span>
        </a>

        <div className="tj-footer-bottom">
          <nav className="tj-footer-links" aria-label="Footer navigation">
            <a href="/mandates">Mandates</a>
            <a href="/history">History</a>
            <a href="/house">Agent</a>
          </nav>

          <div className="tj-footer-base">
            <div className="tj-footer-meta">
              <p className="tj-footer-copy">© 2026 Taojia</p>
              <a
                href="https://x.com/taojia_ai"
                target="_blank"
                rel="noopener noreferrer"
                className="tj-footer-x"
                aria-label="Taojia on X (@taojia_ai)"
                title="https://x.com/taojia_ai"
              >
                <XLogoIcon />
                <span>@taojia_ai</span>
              </a>
            </div>
            <p className="tj-footer-legal">
              Taojia is not affiliated with Robinhood. Stock Tokens are debt securities issued by
              Robinhood Assets (Jersey) Limited, not shares. Nothing here is financial or legal
              advice.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
