import { describe, expect, it } from 'vitest';
import { parseQr } from '../src/mobile/qr';

describe('parseQr', () => {
  it('lee el QR de la app de la tele', () => {
    expect(parseQr('khamebox://tv?h=192.168.1.20&p=8787')).toEqual({ kind: 'tv', host: '192.168.1.20', port: 8787 });
    expect(parseQr('  khamebox://tv?h=10.0.0.5&p=8788\n')).toEqual({ kind: 'tv', host: '10.0.0.5', port: 8788 });
  });
  it('lee el QR de la página del PC', () => {
    expect(parseQr('https://192.168.1.33:8443/movil?sala=ab12c')).toEqual({ kind: 'pc', host: '192.168.1.33', room: 'AB12C', url: 'https://192.168.1.33:8443/movil?sala=ab12c' });
  });
  it('lee el QR que abre la app, con el puerto del PC', () => {
    expect(parseQr('http://192.168.1.33:8090/abrir?sala=AB12C')).toEqual({ kind: 'pc', host: '192.168.1.33', port: 8090, room: 'AB12C', url: 'http://192.168.1.33:8090/abrir?sala=AB12C' });
  });
  it('trae el nombre Bluetooth para cuando no hay WiFi', () => {
    expect(parseQr('khamebox://tv?h=10.0.0.5&p=8788&bt=Tele%20sal%C3%B3n')).toEqual({ kind: 'tv', host: '10.0.0.5', port: 8788, bt: 'Tele salón' });
    expect(parseQr('http://192.168.1.33:8080/abrir?sala=AB12C&bt=MI-PC')).toMatchObject({ kind: 'pc', bt: 'MI-PC' });
  });
  it('rechaza lo que no es de KhameBox', () => {
    expect(parseQr('hola')).toBeNull();
    expect(parseQr('https://example.com/')).toBeNull();
    expect(parseQr('https://192.168.1.33:8443/movil?sala=XX')).toBeNull();
    expect(parseQr('khamebox://tv?h=nope&p=8787')).toBeNull();
    expect(parseQr('khamebox://tv?h=192.168.1.20')).toBeNull();
  });
});
