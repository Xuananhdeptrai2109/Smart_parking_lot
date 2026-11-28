import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CarFront,
  Search,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, formatDuration, normalizePlate } from '../lib/format';
import { GateCard, MetricCard, Panel, PanelHeader, StatusPill } from '../components/UI';

const previewToken = import.meta.env.VITE_CAMERA_PREVIEW_TOKEN || '';

function normalizeCameraUrl(value) {
  const trimmed = String(value || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

function CameraPreview() {
  const [cameraUrl, setCameraUrl] = useState(() => localStorage.getItem('cameraPreviewUrl') || 'http://192.168.1.10');
  const [cameraInput, setCameraInput] = useState(cameraUrl);
  const [laneSplitPercent, setLaneSplitPercent] = useState(() => {
    const saved = Number(localStorage.getItem('cameraLaneSplitPercent'));
    return Number.isFinite(saved) && saved >= 35 && saved <= 65 ? saved : 50.2;
  });
  const [enabled, setEnabled] = useState(true);
  const [streamNonce, setStreamNonce] = useState(Date.now());
  const [previewStatus, setPreviewStatus] = useState('loading');
  const reconnectTimer = useRef(null);
  const reconnectAttempt = useRef(0);

  useEffect(() => () => {
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
  }, []);

  function markStreamOnline() {
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    reconnectTimer.current = null;
    reconnectAttempt.current = 0;
    setPreviewStatus('online');
  }

  function reconnectStream() {
    setPreviewStatus('error');
    if (!enabled || reconnectTimer.current) return;
    const delay = Math.min(5000, 1200 + reconnectAttempt.current * 600);
    reconnectTimer.current = setTimeout(() => {
      reconnectTimer.current = null;
      reconnectAttempt.current += 1;
      setPreviewStatus('loading');
      setStreamNonce(Date.now());
    }, delay);
  }

  function saveCameraUrl() {
    const normalized = normalizeCameraUrl(cameraInput);
    if (!normalized) return;
    localStorage.setItem('cameraPreviewUrl', normalized);
    setCameraUrl(normalized);
    setCameraInput(normalized);
    reconnectAttempt.current = 0;
    setPreviewStatus('loading');
    setStreamNonce(Date.now());
  }

  function updateLaneSplit(value) {
    const next = Math.min(65, Math.max(35, Number(value)));
    setLaneSplitPercent(next);
    localStorage.setItem('cameraLaneSplitPercent', String(next));
  }

  const imageUrl = previewToken && cameraUrl
    ? `${cameraUrl}/stream?token=${encodeURIComponent(previewToken)}&v=${streamNonce}`
    : '';
  const statusLabel = previewStatus === 'online'
    ? 'Video trực tiếp'
    : previewStatus === 'error' ? 'Đang kết nối lại' : 'Đang kết nối';

  return (
    <section className="camera-preview-section">
      <div className="camera-preview-head">
        <div>
          <span className="eyebrow">CAMERA BIỂN SỐ · XEM TRƯỚC</span>
          <h3>Căn góc nhận diện biển số tự động</h3>
          <p>Xe đứng trước cảm biến 3 giây sẽ tự chụp ảnh OCR; không cần quẹt thẻ.</p>
        </div>
        <span className={`camera-preview-status ${previewStatus}`}><i />{statusLabel}</span>
      </div>

      <div className="camera-preview-frame">
        {enabled && imageUrl ? (
          <img
            src={imageUrl}
            alt="Hình ảnh trực tiếp từ ESP32-CAM"
            onLoad={markStreamOnline}
            onError={reconnectStream}
          />
        ) : (
          <div className="camera-preview-placeholder"><Camera size={34} /><span>Xem trước đang tạm dừng</span></div>
        )}
        <div className="camera-lane-divider" style={{ left: `${laneSplitPercent}%` }} />
        {enabled && previewStatus === 'online' && (
          <span className="camera-live-badge"><i />LIVE · MJPEG</span>
        )}
        <span className="camera-lane-label exit">CỔNG RA · NỬA TRÁI</span>
        <span className="camera-lane-label entry">CỔNG VÀO · NỬA PHẢI</span>
      </div>

      <div className="camera-preview-controls">
        <label>
          <span>Địa chỉ ESP32-CAM</span>
          <input value={cameraInput} onChange={(event) => setCameraInput(event.target.value)} placeholder="http://192.168.1.10" />
        </label>
        <button className="secondary-button" type="button" onClick={saveCameraUrl}>Lưu địa chỉ</button>
        <button className="secondary-button" type="button" onClick={() => {
          setEnabled((current) => !current);
          setPreviewStatus('loading');
          setStreamNonce(Date.now());
        }}>{enabled ? 'Tạm dừng' : 'Bật xem trước'}</button>
      </div>
      <div className="camera-split-control">
        <div>
          <span>Căn vạch chia theo thanh chắn giữa</span>
          <strong>{laneSplitPercent.toFixed(1)}%</strong>
        </div>
        <input
          type="range"
          min="35"
          max="65"
          step="0.1"
          value={laneSplitPercent}
          onChange={(event) => updateLaneSplit(event.target.value)}
          aria-label="Vị trí vạch chia hai làn"
        />
        <button className="secondary-button" type="button" onClick={() => updateLaneSplit(50.2)}>Đặt lại</button>
      </div>
      {!previewToken && <div className="inline-message">Frontend chưa có VITE_CAMERA_PREVIEW_TOKEN.</div>}
    </section>
  );
}

function SessionResult({ session }) {
  if (!session) return null;
  return (
    <div className="session-result">
      <div className="session-result-head">
        <div className="plate-number">{session.Vehicle?.licensePlate || 'KHÔNG RÕ'}</div>
        <StatusPill status={session.status} />
      </div>
      <div className="session-details-grid">
        <div><span>Mã phiên</span><strong>#{session.id}</strong></div>
        <div><span>Vị trí được cấp</span><strong>{session.AssignedSpot?.spotName || 'Chưa cấp'}</strong></div>
        <div><span>Phương thức xác thực</span><strong>Biển số xe</strong></div>
        <div><span>Thời gian vào</span><strong>{formatDateTime(session.entryTime)}</strong></div>
        <div><span>Đã gửi</span><strong>{formatDuration(session.entryTime)}</strong></div>
        <div><span>Loại xe</span><strong>{session.Vehicle?.vehicleType === 'MOTORBIKE' ? 'Xe máy' : 'Ô tô'}</strong></div>
      </div>
      {session.entryImage && (
        <a className="image-link" href={session.entryImage} target="_blank" rel="noreferrer"><Camera size={16} />Mở ảnh xe vào</a>
      )}
    </div>
  );
}

export default function Access({ access }) {
  const [plate, setPlate] = useState('');
  const [registrationPlate, setRegistrationPlate] = useState('');
  const [registrationMessage, setRegistrationMessage] = useState('');
  const [registering, setRegistering] = useState(false);
  const [session, setSession] = useState(null);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');
  const gates = access?.gates || [];

  async function handleRegister(event) {
    event.preventDefault();
    const normalized = normalizePlate(registrationPlate);
    if (!normalized) {
      setRegistrationMessage('Hãy nhập biển số cần đăng ký.');
      return;
    }
    setRegistering(true);
    setRegistrationMessage('');
    try {
      await api.registerVehicle(normalized, 'CAR');
      setRegistrationPlate(normalized);
      setRegistrationMessage(`Đã đăng ký xe ${normalized}.`);
    } catch (error) {
      setRegistrationMessage(error.message);
    } finally {
      setRegistering(false);
    }
  }

  async function handleSearch(event) {
    event.preventDefault();
    const normalized = normalizePlate(plate);
    if (!normalized) {
      setMessage('Hãy nhập biển số cần tra cứu.');
      return;
    }
    setSearching(true);
    setMessage('');
    setSession(null);
    try {
      setSession(await api.activeSession(normalized));
    } catch (error) {
      setMessage(error.status === 404 ? `Không có phiên đang hoạt động cho xe ${normalized}.` : error.message);
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="dashboard-stack">
      <div className="metrics-grid metrics-grid-compact">
        <MetricCard label="Phiên đang hoạt động" value={access?.activeSessions ?? '—'} detail="Xe hiện có trong bãi" icon={CarFront} tone="blue" />
        <MetricCard label="Xe đã đăng ký" value={access?.registeredVehicles ?? '—'} detail="Biển số được phép vào bãi" icon={ShieldCheck} tone="green" />
        <MetricCard label="Cảm biến cổng" value="4" detail="Trước và sau mỗi barie" icon={CarFront} tone="amber" />
        <MetricCard label="Thời gian chờ chụp" value="3" unit="giây" detail="Cảm biến + camera + backend" icon={Timer} tone="purple" />
      </div>

      <Panel>
        <PanelHeader eyebrow="BARRIER CONTROL" title="Trạng thái cổng ra vào" subtitle="Giao diện chỉ giám sát; lệnh mở cổng do backend xác thực và phát qua MQTT" />
        <div className="gate-grid gate-grid-large">
          {gates.length ? gates.map((gate) => <GateCard gate={gate} key={gate.id} />) : (
            <><GateCard gate={{ direction: 'ENTRY' }} /><GateCard gate={{ direction: 'EXIT' }} /></>
          )}
        </div>
        <CameraPreview />
      </Panel>

      <div className="access-content-grid">
        <Panel>
          <PanelHeader eyebrow="BIỂN SỐ" title="Đăng ký và tra cứu xe" subtitle="Chỉ biển số đã đăng ký mới được phép vào bãi" />
          <form className="plate-search-form vehicle-registration-form" onSubmit={handleRegister}>
            <div className="plate-input"><ShieldCheck size={20} /><input value={registrationPlate} onChange={(event) => setRegistrationPlate(event.target.value)} placeholder="Biển số cần đăng ký" /></div>
            <button className="secondary-button" disabled={registering}>{registering ? 'Đang lưu…' : 'Đăng ký xe'}</button>
          </form>
          {registrationMessage && <div className="inline-message">{registrationMessage}</div>}
          <div className="access-section-divider"><span>Tra cứu phiên đang hoạt động</span></div>
          <form className="plate-search-form" onSubmit={handleSearch}>
            <div className="plate-input"><Search size={20} /><input value={plate} onChange={(event) => setPlate(event.target.value)} placeholder="Ví dụ: 30A-123.45" /></div>
            <button className="primary-button" disabled={searching}>{searching ? 'Đang tìm…' : 'Tra cứu'}</button>
          </form>
          {message && <div className="inline-message">{message}</div>}
          <SessionResult session={session} />
        </Panel>

        <Panel>
          <PanelHeader eyebrow="QUY TRÌNH" title="Xác thực tại cổng" />
          <div className="access-flow">
            <div><span>1</span><Timer /><strong>Phát hiện xe</strong><p>Xe dừng tại cảm biến trước barie trong 3 giây.</p></div>
            <i />
            <div><span>2</span><Camera /><strong>Chụp biển số</strong><p>Nửa phải cho xe vào, nửa trái cho xe ra.</p></div>
            <i />
            <div><span>3</span><ShieldCheck /><strong>Backend xác thực</strong><p>Đối chiếu biển số và sức chứa; cảm biến sau barie xác nhận xe đã đi qua.</p></div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
