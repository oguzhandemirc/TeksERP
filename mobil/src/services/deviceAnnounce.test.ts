import { create } from 'zustand';
import { announceRetryDelay, createAnnounceLoop, startDeviceAnnounce, watchBaseUrlChange } from './deviceAnnounce';

jest.mock('./device.service', () => ({ deviceService: { announce: jest.fn() } }));
jest.mock('../utils/deviceId', () => ({ getOrCreateDeviceId: jest.fn(async () => 'dev-1') }));

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

interface UrlState {
  baseUrl: string;
  isLoaded: boolean;
  set: (url: string) => void;
}
const makeUrlStore = (initial = 'https://auto:4443/api') =>
  create<UrlState>((set) => ({
    baseUrl: initial,
    isLoaded: false,
    set: (url) => set({ baseUrl: url }),
  }));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('announceRetryDelay', () => {
  it('5 sn → 60 sn tavan üstel geri çekilme (eski satır içi formülle aynı)', () => {
    expect([1, 2, 3, 4, 5, 6, 10].map(announceRetryDelay)).toEqual([5000, 10000, 20000, 40000, 60000, 60000, 60000]);
  });
});

describe('createAnnounceLoop', () => {
  it('hata sonrası geri çekilmeyle yeniden dener, başarıda durur', async () => {
    const send = jest.fn().mockRejectedValueOnce(new Error('ağ')).mockResolvedValueOnce(undefined);
    const loop = createAnnounceLoop(send);
    loop.kick();
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(4999);
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await flush();
    expect(send).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(120_000);
    await flush();
    expect(send).toHaveBeenCalledTimes(2);
    loop.dispose();
  });

  it('kick bekleyen denemeyi iptal eder; uçuştaki eski denemenin hatası ikinci yeniden deneme kurmaz', async () => {
    let rejectFirst: (e: Error) => void = () => undefined;
    const send = jest
      .fn()
      .mockImplementationOnce(() => new Promise<void>((_, rej) => (rejectFirst = rej)))
      .mockResolvedValue(undefined);
    const loop = createAnnounceLoop(send);
    loop.kick();
    loop.kick(); // ör. adres değişti — taze başlangıç
    await flush();
    rejectFirst(new Error('eski adres'));
    await flush();
    jest.advanceTimersByTime(120_000);
    await flush();
    expect(send).toHaveBeenCalledTimes(2);
    loop.dispose();
  });

  it('adres yokken (canSend=false) deneme yapılmaz', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const loop = createAnnounceLoop(send, () => false);
    loop.kick();
    await flush();
    expect(send).not.toHaveBeenCalled();
    loop.dispose();
  });

  it('dispose sonrası deneme yapılmaz', async () => {
    const send = jest.fn().mockRejectedValue(new Error('ağ'));
    const loop = createAnnounceLoop(send);
    loop.kick();
    await flush();
    loop.dispose();
    jest.advanceTimersByTime(120_000);
    await flush();
    loop.kick();
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('watchBaseUrlChange — adres değişince announce yeni adrese bir kez gider', () => {
  it('ilk yükleme sayılmaz; dolu→dolu değişimde bir kez (eski hata: yalnız boş→dolu); aynı adres tekrar yazılınca hiç', async () => {
    const store = makeUrlStore();
    const targets: string[] = [];
    const loop = createAnnounceLoop(async () => {
      targets.push(store.getState().baseUrl);
    });
    const unwatch = watchBaseUrlChange(store, () => loop.kick());

    store.setState({ baseUrl: 'https://eski:4443/api', isLoaded: true }); // init
    await flush();
    expect(targets).toEqual([]);

    store.getState().set('https://yeni:4443/api'); // Ayarlar → API Sunucusu → Kaydet
    await flush();
    expect(targets).toEqual(['https://yeni:4443/api']);

    store.getState().set('https://yeni:4443/api');
    await flush();
    expect(targets).toEqual(['https://yeni:4443/api']);

    unwatch();
    store.getState().set('https://baska:4443/api');
    await flush();
    expect(targets).toEqual(['https://yeni:4443/api']);
    loop.dispose();
  });

  it('boş→dolu geçişi de duyurur; adresin boşalması (kullanılamaz işaretlendi) duyurmaz', async () => {
    const store = makeUrlStore('');
    const onChange = jest.fn();
    const unwatch = watchBaseUrlChange(store, onChange);
    store.setState({ isLoaded: true });
    store.getState().set('https://ilk:4443/api');
    expect(onChange).toHaveBeenCalledTimes(1);
    store.getState().set('');
    expect(onChange).toHaveBeenCalledTimes(1);
    unwatch();
  });
});

describe('startDeviceAnnounce — RootNavigator kablolaması', () => {
  it('açılışta bir kez; adres değişince yeni adrese bir kez announce + cihaz sorguları bayatlatılır', async () => {
    jest.useRealTimers();
    const store = makeUrlStore();
    const targets: string[] = [];
    const onBaseUrlChange = jest.fn();
    const announcer = startDeviceAnnounce({
      ready: Promise.resolve().then(() => store.setState({ baseUrl: 'https://eski:4443/api', isLoaded: true })),
      baseUrl: store,
      send: async () => {
        targets.push(store.getState().baseUrl);
      },
      onBaseUrlChange,
    });
    await flush();
    expect(targets).toEqual(['https://eski:4443/api']);
    expect(onBaseUrlChange).not.toHaveBeenCalled();

    store.getState().set('https://10.0.0.5:4443/api');
    await flush();
    expect(targets).toEqual(['https://eski:4443/api', 'https://10.0.0.5:4443/api']);
    expect(onBaseUrlChange).toHaveBeenCalledTimes(1);

    announcer.dispose();
    store.getState().set('https://10.0.0.6:4443/api');
    await flush();
    expect(targets).toHaveLength(2);
  });

  it('açılışta adres yoksa bildirmez; adres girilince bildirir', async () => {
    jest.useRealTimers();
    const store = makeUrlStore('');
    const send = jest.fn().mockResolvedValue(undefined);
    const announcer = startDeviceAnnounce({
      ready: Promise.resolve().then(() => store.setState({ isLoaded: true })),
      baseUrl: store,
      send,
    });
    await flush();
    expect(send).not.toHaveBeenCalled();
    store.getState().set('https://ilk:4443/api');
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
    announcer.dispose();
  });
});
