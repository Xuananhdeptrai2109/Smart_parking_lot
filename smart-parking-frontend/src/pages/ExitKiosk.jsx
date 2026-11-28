import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../lib/api';
import { formatCurrency } from '../lib/format';

const POLL_MS = 2500;
const SUCCESS_MS = 5000;

export default function ExitKiosk({ kioskKey }) {
  const [checkout, setCheckout] = useState(null);
  const [success, setSuccess] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const current = useRef(null);
  const confirming = useRef(false);
  const successUntil = useRef(0);

  const showSuccess = useCallback(() => {
    current.current = null;
    successUntil.current = Date.now() + SUCCESS_MS;
    setCheckout(null);
    setMessage('');
    setSuccess(true);
  }, []);

  useEffect(() => {
    if (!kioskKey) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer;

    async function refresh() {
      try {
        if (confirming.current || Date.now() < successUntil.current) return;
        setSuccess(false);
        const previous = current.current;
        if (previous) {
          const payment = await api.checkout(previous.token, signal).catch((error) => {
            if (error.status === 404 || error.status === 410) return null;
            throw error;
          });
          if (signal.aborted || confirming.current || current.current !== previous) return;
          if (payment?.paymentStatus === 'SUCCESS') {
            showSuccess();
            return;
          }
          if (payment?.paymentStatus === 'PROCESSING') {
            setMessage('');
            return;
          }
          current.current = null;
          setCheckout(null);
        }

        const next = await api.kioskCheckout(kioskKey, signal);
        if (signal.aborted) return;
        current.current = next;
        setCheckout(next);
        setMessage('');
      } catch (error) {
        if (!signal.aborted) setMessage(error.status ? error.message : 'Mất kết nối. Màn hình đang thử lại.');
      } finally {
        if (!signal.aborted) timer = window.setTimeout(refresh, POLL_MS);
      }
    }

    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [kioskKey, showSuccess]);

  async function confirmPayment() {
    if (!checkout || confirming.current) return;
    confirming.current = true;
    setWorking(true);
    setMessage('');
    try {
      await api.confirmQrSandbox(checkout.token);
      showSuccess();
    } catch (error) {
      setMessage(error.status === 404 || error.status === 410
        ? 'Mã đã hết hạn. Vui lòng chờ mã mới.'
        : error.message);
    } finally {
      confirming.current = false;
      setWorking(false);
    }
  }

  return (
    <main className="exit-kiosk" aria-label="Màn hình thanh toán cổng ra">
      {!kioskKey ? <p role="alert">Mở đường dẫn thanh toán riêng dành cho tablet.</p> : success ? (
        <section className="exit-kiosk-panel exit-kiosk-success" role="status">
          <CheckCircle2 size={60} aria-hidden="true" />
          <h1>Thanh toán thành công</h1>
          <p>Vui lòng chờ barie mở trước khi cho xe đi qua.</p>
        </section>
      ) : checkout ? (
        <section className="exit-kiosk-panel" aria-labelledby="exit-checkout-title">
          <h1 id="exit-checkout-title">Thanh toán phí gửi xe</h1>
          {checkout.plate && <p className="exit-kiosk-plate">{checkout.plate}</p>}
          <strong className="exit-kiosk-amount">{formatCurrency(checkout.amount)}</strong>
          <QRCodeSVG className="exit-kiosk-qr" value={checkout.checkoutUrl} size={300} level="M" marginSize={4} title="QR mở trang thanh toán trên điện thoại" />
          <p>Quét mã bằng camera điện thoại để thanh toán thử.</p>
          <button className="primary-button exit-kiosk-confirm" onClick={confirmPayment} disabled={working}>
            {working ? 'Đang xác nhận…' : 'Xác nhận thanh toán'}
          </button>
          <small>Thanh toán mô phỏng · Không chuyển tiền thật</small>
          {message && <p className="exit-kiosk-error" role="alert">{message}</p>}
        </section>
      ) : message ? <p className="exit-kiosk-error" role="alert">{message}</p> : (
        <h1 className="exit-kiosk-idle-title">SMART PARKING LOT</h1>
      )}
    </main>
  );
}
