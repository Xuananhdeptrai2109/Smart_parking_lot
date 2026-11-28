const test = require('node:test');
const assert = require('node:assert/strict');
const prisma = { $transaction() {}, payment: { findUnique() {} } };
const dbModule = require.resolve('../src/config/db');
require.cache[dbModule] = { id: dbModule, filename: dbModule, loaded: true, exports: prisma };
const gateControl = require('../src/services/gateControlService');

const openGate = test.mock.method(gateControl, 'sendGateCommand', async () => ({ delivery: 'PUBLISHED' }));
const { createQrSandbox, getCheckoutByToken, getKioskCheckout, confirmQrSandbox } = require('../src/services/paymentService');

function fixture(t) {
    openGate.mock.resetCalls();
    const gate = { id: 2, direction: 'EXIT', state: 'CLOSED' };
    const exit = { id: 31, gateId: gate.id, direction: 'EXIT', result: 'PENDING', imageUrl: 'https://example.com/exit.jpg' };
    const session = { id: 22, status: 'ACTIVE', Vehicle: { licensePlate: '15A-234.56' }, CardAssignment: null };
    const payment = { id: 33, amount: 10000, paymentStatus: 'PENDING', provider: null, checkoutToken: null };
    const read = () => structuredClone({ ...payment, ParkingSession: { ...session, GatePassageEvent: [exit] } });
    const find = async ({ where }) => (where.checkoutToken ? where.checkoutToken === payment.checkoutToken : where.id === payment.id)
        ? read() : null;
    const tx = {
        payment: {
            findUnique: find,
            findFirst: async ({ where }) => where.paymentStatus.in.includes(payment.paymentStatus)
                && where.ParkingSession.status === session.status
                && where.ParkingSession.GatePassageEvent.some.result === exit.result
                && where.ParkingSession.GatePassageEvent.some.Gate.state === gate.state ? read() : null,
            update: async ({ data }) => { Object.assign(payment, data); return { ...payment, ParkingSession: read().ParkingSession }; },
        },
        parkingSession: { update: async ({ data }) => Object.assign(session, data), findUnique: async () => structuredClone(session) },
        gate: { findUnique: async () => ({ ...gate }), update: async ({ data }) => Object.assign(gate, data) },
        gatePassageEvent: { update: async ({ data }) => Object.assign(exit, data) },
    };

    let previous = Promise.resolve();
    t.mock.method(prisma, '$transaction', (run) => {
        const next = previous.then(() => run(tx));
        previous = next.catch(() => {});
        return next;
    });
    t.mock.method(prisma.payment, 'findUnique', find);
    return { payment };
}

test('the kiosk and operator share a QR, and simultaneous confirmations send only one open command', async (t) => {
    const { payment } = fixture(t);
    const initial = await getKioskCheckout('https://parking.example');
    assert.equal(initial.plate, '15A-234.56');
    assert.match(initial.checkoutUrl, new RegExp('/#/checkout/' + initial.token + '$'));
    assert.equal((await getKioskCheckout('https://parking.example')).token, initial.token);
    assert.equal((await createQrSandbox(payment.id, 'https://parking.example')).checkoutUrl, initial.checkoutUrl);

    const results = await Promise.all([confirmQrSandbox(initial.token), confirmQrSandbox(initial.token)]);
    assert.deepEqual(results.map((result) => result.duplicate).sort(), [false, true]);
    assert.equal(openGate.mock.callCount(), 1);
    assert.equal(openGate.mock.calls[0].arguments[1], 'OPEN');
    assert.equal((await getCheckoutByToken(initial.token)).paymentStatus, 'SUCCESS');
    assert.equal(await getKioskCheckout('https://parking.example'), null);
});

test('an expired or replaced QR cannot open the gate', async (t) => {
    const { payment } = fixture(t);
    const old = await getKioskCheckout('https://parking.example');
    payment.expiresAt = new Date(0);
    assert.equal((await getCheckoutByToken(old.token)).paymentStatus, 'EXPIRED');
    assert.equal(payment.paymentStatus, 'PROCESSING');
    await assert.rejects(confirmQrSandbox(old.token), { statusCode: 410 });
    const renewed = await getKioskCheckout('https://parking.example');
    assert.notEqual(renewed.token, old.token);
    await assert.rejects(confirmQrSandbox(old.token), { statusCode: 404 });
    assert.equal(openGate.mock.callCount(), 0);
});
