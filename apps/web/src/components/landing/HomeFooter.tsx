"use client";

import { STOCK_TOKENS } from "@/lib/chain";
import { TokenMark } from "@/components/app/token-mark";

/** Horizontal pill strip displaying all supported Stock Tokens with optional mandate deep-links. */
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

/** Persistent landing footer CTA, supported stock token strip, navigation, and legal fineprint. */
export function HomeFooter() {
  return (
    <div className="home-footer">
      <div className="wrapper">
        <h4>Trade without showing your hand</h4>
        <LandingTokenStrip interactive size={28} />
        <a href="/mandates/new" className="send">
          <div className="child">
            <span className="elem-1 elem">[</span>
            <span className="elem-2 elem">]</span>
            <span className="elem-3 elem">[</span>
            <span className="elem-4 elem">]</span>
            <div className="circle">
              <div className="inner-circle">
                <p>
                  open
                  <br />
                  mandate
                </p>
              </div>
            </div>
          </div>
        </a>
        <div className="for-social">
          <div className="socials">
            <a href="/mandates">mandates</a>
            <a href="/history">history</a>
            <a href="/house">agent</a>
          </div>
          <div className="bottom">
            <p className="copy">© 2026 Taojia</p>
            <p className="legal">
              Taojia is not affiliated with Robinhood. Stock Tokens are debt securities issued by
              Robinhood Assets (Jersey) Limited, not shares. Nothing here is financial or legal
              advice.
            </p>
          </div>
        </div>
        <div className="points" />
      </div>
    </div>
  );
}
