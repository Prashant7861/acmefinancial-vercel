import Link from "next/link";

const logos = ["Layers", "Sisyphus", "Circooles", "Catalog", "Quotient"];

export default function Home() {
  return (
    <main className="landing">
      <nav className="site-nav wrap">
        <Link href="/" className="brand"><span className="brand-mark">a</span> acme</Link>
        <div className="nav-links"><a href="#features">Features</a><a href="#about">About</a></div>
        <div className="nav-actions"><Link href="/login" className="nav-login">Log in</Link><Link href="/login" className="button button-dark">Get started <span>â†—</span></Link></div>
      </nav>

      <section className="hero wrap">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> FINANCE, MADE CLEARER</div>
          <h1>Make room for<br />what <span>matters.</span></h1>
          <p>Invoices, customers, and cash flow â€” all in one calm, clear place. Less chasing. More making.</p>
          <div className="hero-actions"><Link href="/login" className="button button-dark button-large">Explore your dashboard <span>â†—</span></Link><a href="#features" className="text-action">See how it works <span>â†“</span></a></div>
          <div className="hero-note"><div className="avatar-stack"><i>J</i><i>M</i><i>A</i></div><span>Made for teams who make things happen.</span></div>
        </div>
        <div className="hero-art" aria-label="ACME finance dashboard preview">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="hero-card card-balance"><div className="mini-label">TOTAL REVENUE <span>â†— 12.8%</span></div><div className="hero-total">$48,290<span>.00</span></div><div className="chart"><svg viewBox="0 0 400 112" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#bfde44" stopOpacity=".36"/><stop offset="1" stopColor="#bfde44" stopOpacity="0"/></linearGradient></defs><path d="M0 85 C28 80 37 88 58 67 S91 75 110 57 S139 67 161 46 S186 56 210 31 S248 48 271 40 S310 49 326 23 S354 38 377 12 L400 16 L400 112 L0 112Z" fill="url(#fill)"/><path d="M0 85 C28 80 37 88 58 67 S91 75 110 57 S139 67 161 46 S186 56 210 31 S248 48 271 40 S310 49 326 23 S354 38 377 12 L400 16" fill="none" stroke="#9ab51c" strokeWidth="3" strokeLinecap="round"/></svg></div><div className="chart-months"><span>Jan</span><span>Feb</span><span>Mar</span><span>Apr</span><span>May</span><span>Jun</span></div></div>
          <div className="hero-card card-invoice"><div className="invoice-icon">â†—</div><div><strong>Invoice paid</strong><small>Olivia Rhye Â· #INV-0038</small></div><b>+$2,400</b></div>
          <div className="hero-sticker"><span>âœ³</span> Your next<br />big thing starts here.</div>
        </div>
      </section>

      <section className="trusted wrap"><span>TRUSTED BY PEOPLE BUILDING WHATâ€™S NEXT</span><div className="logo-row">{logos.map((name, i) => <strong key={name}><i>{["â—ˆ", "âœ³", "â—’", "â–¦", "â—‰"][i]}</i>{name}</strong>)}</div></section>

      <section className="feature-section wrap" id="features">
        <div className="section-intro"><div className="eyebrow">A LITTLE LESS BUSYWORK</div><h2>All the moving parts,<br />moving <span>together.</span></h2><p>The tools you need to keep your business in motion, without the noise.</p></div>
        <div className="feature-grid">
          <article className="feature-card"><div className="feature-icon lime">â†—</div><h3>Get paid, sooner.</h3><p>Create and track invoices without losing the thread. See whatâ€™s paid, whatâ€™s pending, and what needs a nudge.</p><div className="feature-line"><span className="line-avatar">OR</span><div><b>Olivia Rhye</b><small>Invoice #INV-0038</small></div><strong className="paid-tag">Paid</strong></div></article>
          <article className="feature-card"><div className="feature-icon violet">âŒ˜</div><h3>Know your numbers.</h3><p>A clear view of income and outstanding payments helps you make the next move with confidence.</p><div className="metric-preview"><span>COLLECTED THIS MONTH</span><b>$12,450</b><small>â†— 8.2% <i>vs. last month</i></small></div></article>
          <article className="feature-card" id="about"><div className="feature-icon orange">â—Ž</div><h3>People, remembered.</h3><p>Keep customer details and every invoice together, so the important stuff is always close at hand.</p><div className="people-preview"><i>KM</i><i>OR</i><i>PH</i><i>+4</i><span>7 customers</span></div></article>
        </div>
      </section>
      <footer className="site-footer wrap"><Link href="/" className="brand"><span className="brand-mark">a</span> acme</Link><span>Less chasing. More making.</span><Link href="/login">Open the demo â†—</Link></footer>
    </main>
  );
}

