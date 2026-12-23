import { expect, it, vi } from 'vitest';
import { createFakePort } from '../dev/fakePort';
import { createUpdateController, type UpdatePort } from '../src/update/index';

const open = (port: UpdatePort) => {
  const controller = createUpdateController(port);
  const steps: string[] = [];
  controller.subscribe((s) => steps.at(-1) !== s.step && steps.push(s.step));
  return { controller, steps };
};

it('확인 → 받기 → 설치', async () => {
  const install = vi.fn();
  const { controller, steps } = open(createFakePort('update', install, 1));
  expect(controller.install()).toBe(false);
  await controller.download();
  await controller.check();
  await controller.download();
  expect(controller.getState()).toEqual({ step: 'ready', version: '1.2.0' });
  expect(steps).toEqual(['checking', 'available', 'downloading', 'ready']);
  // 받아 둔 뒤 다시 확인해도 잃지 않는다
  await controller.check();
  expect(controller.install()).toBe(true);
  expect(install).toHaveBeenCalledOnce();
});

it('받다가 실패하면 다시 받을 수 있다', async () => {
  const { controller } = open(createFakePort('download-fails', () => {}, 1));
  await controller.check();
  await controller.download();
  expect(controller.getState()).toMatchObject({ step: 'error', during: 'download', version: '1.2.0' });
  await controller.download();
  expect(controller.getState()).toMatchObject({ step: 'ready' });
});

it('확인에 실패하면 알리고 다시 확인할 수 있다', async () => {
  const { controller } = open(createFakePort('check-fails', () => {}, 1));
  await controller.check();
  expect(controller.getState()).toMatchObject({ step: 'error', during: 'check' });
  await controller.download();
  expect(controller.getState()).toMatchObject({ step: 'error', during: 'check' });
});

it('동시에 여러 번 눌러도 한 번만 받고, 진행률은 줄지 않는다', async () => {
  const download = vi.fn(async (report: (percent: number) => void) => {
    report(50);
    report(20);
  });
  const { controller } = open({ check: async () => ({ version: '2.0.0' }), download, install: () => {} });
  const percents: number[] = [];
  controller.subscribe((s) => s.step === 'downloading' && percents.push(s.percent));
  await controller.check();
  await Promise.all([controller.download(), controller.download()]);
  expect(download).toHaveBeenCalledOnce();
  expect(percents).toEqual([0, 50, 50]);
});
