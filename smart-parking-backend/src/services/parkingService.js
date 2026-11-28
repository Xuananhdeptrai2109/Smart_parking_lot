const prisma = require('../config/db');
const { PARKING_SPOT_NAMES } = require('../config/parking');
const eventBus = require('../infrastructure/eventBus');
const realtime = require('../infrastructure/realtime');
const AppError = require('../utils/AppError');
const { parseOccurredAt } = require('../utils/normalizers');
const commandService = require('./commandService');

function summarizeSpots(spots) {
    const counts = spots.reduce((result, spot) => {
        result[spot.status] = (result[spot.status] || 0) + 1;
        return result;
    }, {});

    const available = counts.FREE || 0;
    return {
        capacity: spots.length,
        available,
        occupied: counts.OCCUPIED || 0,
        reserved: counts.RESERVED || 0,
        maintenance: counts.MAINTENANCE || 0,
        isFull: available === 0,
        spots,
    };
}

function statusFromOccupancy(occupied) {
    return occupied ? 'OCCUPIED' : 'FREE';
}

async function getLotStatus() {
    const spots = await prisma.parkingSpot.findMany({
        where: { spotName: { in: PARKING_SPOT_NAMES } },
        include: { Zone: true },
        orderBy: [{ zoneId: 'asc' }, { spotName: 'asc' }],
    });
    return summarizeSpots(spots);
}

async function processSpotState(input) {
    const eventId = typeof input.eventId === 'string' ? input.eventId.trim() : '';
    const spotName = typeof input.spotName === 'string' ? input.spotName.trim().toUpperCase() : '';
    const occurredAt = parseOccurredAt(input.occurredAt);

    if (!eventId || eventId.length > 90 || !spotName || typeof input.occupied !== 'boolean' || !occurredAt) {
        throw new AppError('eventId, spotName, occupied và occurredAt hợp lệ là bắt buộc.', 400);
    }
    if (!PARKING_SPOT_NAMES.includes(spotName)) {
        throw new AppError(`Vị trí đỗ ${spotName} không thuộc thiết kế A1–A4.`, 404);
    }

    const distanceCm = input.distanceCm == null ? null : Number(input.distanceCm);
    if (distanceCm != null && (!Number.isFinite(distanceCm) || distanceCm < 0)) {
        throw new AppError('distanceCm phải là một số không âm.', 400);
    }

    const result = await prisma.$transaction(async (tx) => {
        const duplicate = await tx.spotStateEvent.findUnique({ where: { eventId } });
        if (duplicate) {
            const spot = await tx.parkingSpot.findUnique({ where: { id: duplicate.spotId } });
            return { spot, event: duplicate, duplicate: true };
        }

        const spot = await tx.parkingSpot.findFirst({ where: { spotName } });
        if (!spot) {
            throw new AppError(`Không tìm thấy vị trí đỗ ${spotName}.`, 404);
        }

        // Trạng thái thực tế của chỗ đỗ phải theo cảm biến. Khi xe đã rời ô
        // đủ 5 giây, ô được trả về FREE dù phiên xe đang chờ thanh toán/cổng ra.
        const nextStatus = statusFromOccupancy(input.occupied);

        const updatedSpot = await tx.parkingSpot.update({
            where: { id: spot.id },
            data: {
                status: nextStatus,
                lastDistanceCm: distanceCm,
                lastUpdated: occurredAt,
            },
        });
        const event = await tx.spotStateEvent.create({
            data: {
                eventId,
                spotId: spot.id,
                occupied: input.occupied,
                distanceCm,
                status: nextStatus,
                occurredAt,
            },
        });

        return { spot: updatedSpot, event, duplicate: false };
    });

    if (!result.duplicate) {
        const ledColor = result.spot.status === 'OCCUPIED' ? 'RED' : 'GREEN';
        const payload = {
            commandId: `${eventId}:led`,
            type: 'led.set',
            spotName: result.spot.spotName,
            color: ledColor,
            issuedAt: new Date().toISOString(),
        };
        await commandService.dispatch({
            commandId: payload.commandId,
            domain: 'PARKING',
            deviceCode: result.spot.ledDeviceCode,
            topic: eventBus.topics.command('led', result.spot.ledDeviceCode),
            commandType: 'LED_SET',
            payload,
            retained: true,
        });
    }

    const lot = await getLotStatus();
    await eventBus.publish(eventBus.topics.state('parking-lot'), lot, { retain: true });
    realtime.emit('spot_status_changed', { spot: result.spot, lot });

    return { ...result, lot };
}

async function resetData() {
    const deleted = await prisma.$transaction(async (tx) => {
        const result = {};

        result.payments = (await tx.payment.deleteMany()).count;
        result.gateEvents = (await tx.gatePassageEvent.deleteMany()).count;
        result.cameraCaptures = (await tx.cameraCapture.deleteMany()).count;
        result.cardAssignments = (await tx.cardAssignment.deleteMany()).count;
        result.parkingSessions = (await tx.parkingSession.deleteMany()).count;
        result.spotEvents = (await tx.spotStateEvent.deleteMany()).count;

        result.fireActions = (await tx.fireAction.deleteMany()).count;
        result.fireSnapshots = (await tx.fireDetectionSnapshot.deleteMany()).count;
        result.fireIncidents = (await tx.fireIncident.deleteMany()).count;
        result.incidentLogs = (await tx.incidentLog.deleteMany()).count;

        result.deviceCommands = (await tx.deviceCommand.deleteMany()).count;
        result.deviceEvents = (await tx.deviceEvent.deleteMany()).count;

        await tx.accessCard.updateMany({ data: { status: 'AVAILABLE' } });
        await tx.parkingSpot.updateMany({
            data: {
                status: 'FREE',
                lastDistanceCm: null,
                lastUpdated: new Date(),
            },
        });
        await tx.gate.updateMany({
            data: {
                state: 'CLOSED',
                openAngle: 90,
                closedAngle: 0,
            },
        });
        await tx.ioTDevice.updateMany({
            data: {
                status: 'ONLINE',
                lastSeenAt: new Date(),
            },
        });

        return result;
    });

    const lot = await getLotStatus();
    await eventBus.publish(eventBus.topics.state('parking-lot'), lot, { retain: true });
    realtime.emit('spot_status_changed', { lot });
    realtime.emit('gate_state_changed', { gate: { gateCode: 'ENTRY_GATE', state: 'CLOSED' } });
    realtime.emit('gate_state_changed', { gate: { gateCode: 'EXIT_GATE', state: 'CLOSED' } });

    return { reset: true, deleted, lot };
}

module.exports = {
    summarizeSpots,
    statusFromOccupancy,
    getLotStatus,
    processSpotState,
    resetData,
};
