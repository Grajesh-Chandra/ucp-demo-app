const express = require('express');
const router = express.Router();
const { logEvent } = require('../logger');

const UCP_VERSION = '2026-01-11';
const SERVER_BASE = 'http://localhost:4000';

router.get('/.well-known/ucp', (req, res) => {
  logEvent('DISCOVERY', 'Platform requesting business profile');

  const profile = {
    ucp: {
      version: UCP_VERSION,
      services: {
        'dev.ucp.shopping': {
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specs/shopping',
          rest: {
            schema: 'https://ucp.dev/services/shopping/openapi.json',
            endpoint: `${SERVER_BASE}/`,
          },
          mcp: null,
          a2a: null,
          embedded: null,
        },
      },
      capabilities: [
        {
          name: 'dev.ucp.shopping.checkout',
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specs/shopping/checkout',
          schema: 'https://ucp.dev/schemas/shopping/checkout.json',
          extends: null,
          config: null,
        },
        {
          name: 'dev.ucp.shopping.discount',
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specs/shopping/discount',
          schema: 'https://ucp.dev/schemas/shopping/discount.json',
          extends: 'dev.ucp.shopping.checkout',
          config: null,
        },
        {
          name: 'dev.ucp.shopping.fulfillment',
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specs/shopping/fulfillment',
          schema: 'https://ucp.dev/schemas/shopping/fulfillment.json',
          extends: 'dev.ucp.shopping.checkout',
          config: null,
        },
      ],
    },
    payment: {
      handlers: [
        {
          id: 'mock_payment_handler',
          name: 'dev.ucp.mock_payment',
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specs/mock',
          config_schema: 'https://ucp.dev/schemas/mock.json',
          instrument_schemas: [
            'https://ucp.dev/schemas/shopping/types/card_payment_instrument.json',
          ],
          config: {
            supported_tokens: ['success_token', 'fail_token'],
          },
        },
        {
          id: 'google_pay',
          name: 'google.pay',
          version: UCP_VERSION,
          spec: 'https://example.com/spec',
          config_schema: 'https://example.com/schema',
          instrument_schemas: [
            'https://ucp.dev/schemas/shopping/types/gpay_card_payment_instrument.json',
          ],
          config: {
            api_version: 2,
            api_version_minor: 0,
            merchant_info: {
              merchant_name: 'Bloom & Petal Flower Shop',
              merchant_id: 'UCP_DEMO',
              merchant_origin: 'localhost',
            },
            allowed_payment_methods: [
              {
                type: 'CARD',
                parameters: {
                  allowedAuthMethods: ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
                  allowedCardNetworks: ['VISA', 'MASTERCARD', 'AMEX'],
                },
                tokenization_specification: [
                  {
                    type: 'PAYMENT_GATEWAY',
                    parameters: [
                      {
                        gateway: 'example',
                        gatewayMerchantId: 'exampleGatewayMerchantId',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    signing_keys: null,
  };

  logEvent('DISCOVERY', `Returning profile with ${profile.ucp.capabilities.length} capabilities, ${profile.payment.handlers.length} payment handlers`);
  res.json(profile);
});

module.exports = router;
