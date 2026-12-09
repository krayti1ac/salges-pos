import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildMdfWhatsAppReportMessage,
  buildResponsableMdfWhatsAppUrl,
  resolveMdfMapsLink,
} from '../lib/mdf-whatsapp.ts'

test('buildMdfWhatsAppReportMessage matches exact Danone MDF WhatsApp specification', () => {
  const msg = buildMdfWhatsAppReportMessage({
    refClient: '5597',
    clientNom: 'zeg25 MOHAMED EL BOUTOUBI',
    codeFrigo: 'EVR06501500352',
    serialFrigo: '111504278',
    typePanne: 'RESSORT PORTE',
    gpsLink: 'https://maps.app.goo.gl/MqEzRUvKL82zJbDu6',
    clientTel: '0624361995',
    vendeurNom: 'MDF',
    vendeurTel: '0654051029',
  })

  const expected = [
    '( 5597 ) zeg25 MOHAMED EL BOUTOUBI / EVR06501500352:*111504278*',
    '',
    '▫  🔧  *RESSORT PORTE*',
    '▫ 🌍  https://maps.app.goo.gl/MqEzRUvKL82zJbDu6  ☎ 0624361995',
    '▫ 🚛  MDF 📱0654051029',
  ].join('\n')

  assert.equal(msg, expected)
})

test('buildMdfWhatsAppReportMessage avoids duplicating EVR code already present in clientNom', () => {
  const msg = buildMdfWhatsAppReportMessage({
    refClient: '5597',
    clientNom: 'zeg25 MOHAMED EL BOUTOUBI / EVR06501500352',
    codeFrigo: 'EVR06501500352',
    serialFrigo: '111504278',
    typePanne: 'RESSORT PORTE',
    gpsLink: 'https://maps.app.goo.gl/MqEzRUvKL82zJbDu6',
    clientTel: '06 24 36 19 95',
    vendeurNom: 'MDF',
    vendeurTel: '06 54 05 10 29',
  })

  const expected = [
    '( 5597 ) zeg25 MOHAMED EL BOUTOUBI / EVR06501500352:*111504278*',
    '',
    '▫  🔧  *RESSORT PORTE*',
    '▫ 🌍  https://maps.app.goo.gl/MqEzRUvKL82zJbDu6  ☎ 0624361995',
    '▫ 🚛  MDF 📱0654051029',
  ].join('\n')

  assert.equal(msg, expected)
})

test('resolveMdfMapsLink extracts embedded maps.app.goo.gl URL or builds coordinates URL', () => {
  assert.equal(
    resolveMdfMapsLink({
      address: 'KAS:RUE HOUSIEMA https://maps.app.goo.gl/PJhir5qyKTqncGD86',
    }),
    'https://maps.app.goo.gl/PJhir5qyKTqncGD86'
  )

  assert.equal(
    resolveMdfMapsLink({
      latitude: 35.1741,
      longitude: -2.9287,
    }),
    'https://www.google.com/maps?q=35.1741,-2.9287'
  )
})

test('buildResponsableMdfWhatsAppUrl strictly targets office-configured responsible number', () => {
  assert.equal(buildResponsableMdfWhatsAppUrl('', 'test'), null)
  assert.equal(buildResponsableMdfWhatsAppUrl(null, 'test'), null)

  const url = buildResponsableMdfWhatsAppUrl('0661234567', 'Hello MDF')
  assert.equal(url, 'https://wa.me/212661234567?text=Hello%20MDF')
})
