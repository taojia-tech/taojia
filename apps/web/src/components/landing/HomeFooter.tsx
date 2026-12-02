"use client";

export function HomeFooter() {
  return (
    <div className="home-footer">
      <div className="wrapper">
        <h4>Let&apos;s innovate together</h4>
        <a href="/labs" className="send">
          <div className="child">
            <span className="elem-1 elem">[</span>
            <span className="elem-2 elem">]</span>
            <span className="elem-3 elem">[</span>
            <span className="elem-4 elem">]</span>
            <div className="circle">
              <div className="inner-circle">
                <p>
                  send
                  <br />
                  message
                </p>
              </div>
            </div>
          </div>
        </a>
        <div className="for-social">
          <div className="socials">
            <a target="_blank" rel="noreferrer" href="https://www.linkedin.com/company/noomoagency/mycompany/">
              linkedin
            </a>
            <a target="_blank" rel="noreferrer" href="mailto:hello@noomoagency.com">
              hello@noomoagency.com
            </a>
            <a target="_blank" rel="noreferrer" href="https://twitter.com/NoomoAgency">
              twitter
            </a>
          </div>
          <div className="bottom">
            <p className="copy">© All rights reserved</p>
          </div>
        </div>
        <div className="points" />
      </div>
    </div>
  );
}