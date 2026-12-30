import { Button } from 'design-kit/core/inputs/button';
import { Field } from 'design-kit/core/inputs/field';
import { Input } from 'design-kit/core/inputs/input';
import { useState, type FormEvent } from 'react';
import { IAuthService, Profile, type AuthInfo } from '../../../../platform/auth/common/auth';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';

type Person = NonNullable<AuthInfo['person']>;
type Problems = Partial<Record<keyof Profile, string>>;

/** 간직하고 있는 계정 정보. 이름과 이메일만 고친다. 다른 사람으로 들어오면 key로 새로 그린다 */
export function ProfileForm({ person, canEdit, isRemembered, plan }: { person: Person; canEdit: boolean; isRemembered: boolean; plan: string }) {
  const auth = useService(IAuthService);
  const notifications = useService(INotificationService);
  const [name, setName] = useState(person.name);
  const [email, setEmail] = useState(person.email ?? '');
  const [problems, setProblems] = useState<Problems>({});
  const [saving, setSaving] = useState(false);
  const isChanged = name.trim() !== person.name || email.trim() !== (person.email ?? '');

  const reset = () => {
    setName(person.name);
    setEmail(person.email ?? '');
    setProblems({});
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!isChanged || saving) return;
    const parsed = Profile.safeParse({ name, email });
    if (!parsed.success) return setProblems(Object.fromEntries(parsed.error.issues.map(({ path, message }) => [path[0], message])));
    setProblems({});
    setSaving(true);
    try {
      await auth.updateProfile(parsed.data);
      setName(parsed.data.name);
      setEmail(parsed.data.email ?? '');
      notifications.info('계정 정보를 저장했습니다');
    } catch (error) {
      notifications.error(error, '계정 정보를 저장하지 못했습니다');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="app-account-profile" aria-label="계정 정보" noValidate onSubmit={(event) => void save(event)}>
      <Field.Root invalid={problems.name !== undefined}>
        <Field.Label>이름</Field.Label>
        <Input size="sm" value={name} disabled={!canEdit} onValueChange={setName} />
        {problems.name && <Field.Error match>{problems.name}</Field.Error>}
      </Field.Root>
      <Field.Root invalid={problems.email !== undefined}>
        <Field.Label>이메일</Field.Label>
        <Input size="sm" type="email" value={email} disabled={!canEdit} placeholder="없음" onValueChange={setEmail} />
        {problems.email && <Field.Error match>{problems.email}</Field.Error>}
      </Field.Root>
      <dl>
        <dt>요금제</dt><dd>{plan}</dd>
        <dt>팀</dt><dd>{person.team ?? '없음 (개인)'}</dd>
        <dt>팀에서의 역할</dt><dd>{person.role ?? '없음'}</dd>
        <dt>계정 번호</dt><dd><code>{person.userId}</code><small>대화의 주인을 가리는 번호라 바꿀 수 없습니다</small></dd>
        <dt>로그인 유지</dt><dd>{isRemembered ? '이 컴퓨터에 잠가서 보관함' : '보관하지 못함. 앱을 다시 켜면 다시 로그인해야 합니다'}</dd>
      </dl>
      {canEdit ? (
        <div className="app-account-row">
          <Button type="submit" size="sm" disabled={!isChanged || saving}>저장</Button>
          <Button size="sm" variant="ghost" disabled={!isChanged || saving} onClick={reset}>되돌리기</Button>
        </div>
      ) : <small>이 로그인에서는 이름과 이메일을 여기서 고칠 수 없습니다</small>}
    </form>
  );
}
