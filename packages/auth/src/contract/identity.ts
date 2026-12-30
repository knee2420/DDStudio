import { z } from 'zod';

/** 누구인가. 무엇을 할 수 있는지(요금제)는 여기 없다 */
export const Identity = z.object({
  userId: z.string().min(1),
  name: z.string(),
  email: z.string().nullable(),
  /** 개인으로 쓰면 null */
  team: z.object({ id: z.string().min(1), name: z.string() }).nullable(),
  /** 팀 안에서의 역할. 개인이면 null */
  role: z.string().nullable(),
});
export type Identity = z.infer<typeof Identity>;

/** 사람이 스스로 고치는 것. 번호, 팀, 역할은 서버가 정한다 */
export type ProfileChange = Partial<Pick<Identity, 'name' | 'email'>>;
