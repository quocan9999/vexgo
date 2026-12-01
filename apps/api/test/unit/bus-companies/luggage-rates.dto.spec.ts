import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { UpdateLuggageRatesDto } from '../../../src/bus-companies/dto/luggage-rates.dto.js';

describe('UpdateLuggageRatesDto', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  const validDefault = {
    packageS: 50000,
    packageM: 80000,
    packageL: 120000,
    packageXL: 180000,
  };

  it('rejects negative rates inside routes overrides', async () => {
    await expect(
      pipe.transform(
        {
          default: validDefault,
          routes: {
            '7': {
              inherit: false,
              packageS: -1000,
            },
          },
        },
        { type: 'body', metatype: UpdateLuggageRatesDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects non-boolean inherit or unknown fields inside routes overrides', async () => {
    await expect(
      pipe.transform(
        {
          default: validDefault,
          routes: {
            '7': {
              inherit: 'false',
              unknownField: 123,
            },
          },
        },
        { type: 'body', metatype: UpdateLuggageRatesDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts valid default and routes overrides', async () => {
    const result = await pipe.transform(
      {
        default: validDefault,
        routes: {
          '7': {
            inherit: false,
            packageS: 60000,
            fragileSurcharge: 25000,
          },
        },
      },
      { type: 'body', metatype: UpdateLuggageRatesDto },
    );

    expect(result.routes?.['7']).toMatchObject({
      inherit: false,
      packageS: 60000,
      fragileSurcharge: 25000,
    });
  });
});
