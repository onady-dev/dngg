import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GrantCompRequestDto } from './admin.request.dto';

const errorsOf = async (body: object) =>
  validate(plainToInstance(GrantCompRequestDto, body));

describe('GrantCompRequestDto', () => {
  test.each([
    [{ days: 30 }],
    [{ days: 365, note: '자체 팀' }],
    [{ days: null }],
  ])('허용: %p', async (body) => {
    expect(await errorsOf(body)).toHaveLength(0);
  });

  test.each([[{ days: 7 }], [{ days: '30' }], [{ note: 'x'.repeat(101) }]])(
    '거부: %p',
    async (body) => {
      expect((await errorsOf(body)).length).toBeGreaterThan(0);
    },
  );
});
