import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  send: vi.fn().mockResolvedValue(undefined),
  setApiKey: vi.fn(),
  notifyOwner: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@sendgrid/mail', () => ({ default: { send: mocks.send, setApiKey: mocks.setApiKey } }));
vi.mock('./_core/notification', () => ({ notifyOwner: mocks.notifyOwner }));

const quote = {
  customerName: 'John <b>Doe</b>', customerEmail: 'john@example.com',
  company: 'Test & Company', phone: '+971-50-1234567', industry: 'Manufacturing',
  items: [
    { partNumber: 'VALVE-001', description: 'Industrial Valve', quantity: 10 },
    { partNumber: 'PUMP-002', description: 'Water Pump', quantity: 5 },
  ],
};
const contact = {
  name: 'Alice Johnson', email: 'alice@example.com', phone: '+971-50-5555555',
  subject: 'Technical Support', message: 'A <script>alert(1)</script> message & details',
};

describe('Email Confirmation System', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv('SENDGRID_API_KEY', 'test-only-mocked-key');
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it('sends the quote confirmation to the intended recipient with both items', async () => {
    const { sendQuoteConfirmationEmail } = await import('./email');
    await sendQuoteConfirmationEmail(quote);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    const payload = mocks.send.mock.calls[0][0];
    expect(payload.to).toBe(quote.customerEmail);
    expect(payload.subject).toBe('Quote Request Received - ARWAD Trading');
    expect(payload.html).toContain('VALVE-001');
    expect(payload.html).toContain('PUMP-002');
    expect(payload.html).toContain('Industrial Valve');
    expect(payload.html).toContain('Water Pump');
    expect(payload.html.length).toBeGreaterThan(1000);
    expect(payload.html).toContain('John &lt;b&gt;Doe&lt;/b&gt;');
    expect(payload.html).toContain('Test &amp; Company');
  });

  it('sends contact confirmation and escapes user-supplied HTML', async () => {
    const { sendContactConfirmationEmail } = await import('./email');
    await sendContactConfirmationEmail(contact);
    const payload = mocks.send.mock.calls[0][0];
    expect(payload.to).toBe(contact.email);
    expect(payload.subject).toBe('Message Received - ARWAD Trading');
    expect(payload.html).toContain('Technical Support');
    expect(payload.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(payload.html).not.toContain('<script>');
  });

  it('preserves long messages', async () => {
    const { sendContactConfirmationEmail } = await import('./email');
    const message = 'Long message. '.repeat(50);
    await sendContactConfirmationEmail({ ...contact, message });
    expect(mocks.send.mock.calls[0][0].html).toContain(message);
  });

  it('does not send when provider configuration is missing', async () => {
    vi.stubEnv('SENDGRID_API_KEY', '');
    const { sendQuoteConfirmationEmail, sendContactConfirmationEmail } = await import('./email');
    await sendQuoteConfirmationEmail(quote);
    await sendContactConfirmationEmail(contact);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('notifies the owner if the mocked provider rejects delivery', async () => {
    mocks.send.mockRejectedValueOnce(new Error('mock delivery failure'));
    const { sendQuoteConfirmationEmail } = await import('./email');
    await expect(sendQuoteConfirmationEmail(quote)).resolves.toBeUndefined();
    expect(mocks.notifyOwner).toHaveBeenCalledWith(expect.objectContaining({ title: 'Email Send Failed' }));
  });
});
