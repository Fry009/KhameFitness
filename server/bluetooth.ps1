# Recibe al movil por Bluetooth (RFCOMM) y lo conecta con el servidor local del juego.
# Lo arranca server/links.mjs y termina solo cuando se cierra el servidor (fin de stdin).
param([int]$Port = 8080)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Threading;

public static class KhameBluetooth {
    const AddressFamily Family = (AddressFamily)32;           // AF_BTH
    // El mismo identificador que Radio.java en las apps.
    static readonly Guid Service = new Guid("6b8f0c52-3a5e-4d0e-9a51-7f2d1c9b4e10");

    // SOCKADDR_BTH: familia (2), direccion (8), servicio (16), canal (4).
    class BthEndPoint : EndPoint {
        byte[] raw = new byte[30];
        public BthEndPoint() { for (int i = 26; i < 30; i++) raw[i] = 0xFF; }   // canal libre (BT_PORT_ANY)
        public uint Channel { get { return BitConverter.ToUInt32(raw, 26); } }
        public override AddressFamily AddressFamily { get { return Family; } }
        public override SocketAddress Serialize() {
            SocketAddress a = new SocketAddress(Family, 30);
            for (int i = 2; i < 30; i++) a[i] = raw[i];
            return a;
        }
        public override EndPoint Create(SocketAddress a) {
            BthEndPoint e = new BthEndPoint();
            for (int i = 2; i < 30 && i < a.Size; i++) e.raw[i] = a[i];
            return e;
        }
    }

    [StructLayout(LayoutKind.Sequential)] struct Addr { public IntPtr Data; public int Size; }
    [StructLayout(LayoutKind.Sequential)] struct CsAddr {
        public Addr Local; public Addr Remote; public int Type; public int Protocol;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct QuerySet {
        public int Size; public string Name; public IntPtr ClassId; public IntPtr Version; public string Comment;
        public int NameSpace; public IntPtr Provider; public string Context; public int Protocols; public IntPtr ProtocolList;
        public string Query; public int AddrCount; public IntPtr Addrs; public int Flags; public IntPtr Blob;
    }
    [DllImport("ws2_32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "WSASetServiceW")]
    static extern int WSASetService(ref QuerySet q, int op, int flags);

    static void Publish(EndPoint ep) {
        SocketAddress sa = ep.Serialize();
        IntPtr raw = Marshal.AllocHGlobal(sa.Size);
        for (int i = 0; i < sa.Size; i++) Marshal.WriteByte(raw, i, sa[i]);
        Addr here = new Addr { Data = raw, Size = sa.Size };
        CsAddr cs = new CsAddr { Local = here, Remote = here, Type = 1, Protocol = 3 };
        IntPtr csp = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(CsAddr)));
        Marshal.StructureToPtr(cs, csp, false);
        IntPtr id = Marshal.AllocHGlobal(16);
        Marshal.Copy(Service.ToByteArray(), 0, id, 16);
        QuerySet q = new QuerySet { Name = "KhameBox", ClassId = id, NameSpace = 16, AddrCount = 1, Addrs = csp };
        q.Size = Marshal.SizeOf(typeof(QuerySet));
        if (WSASetService(ref q, 0, 0) != 0) throw new SocketException(Marshal.GetLastWin32Error());
    }

    static void Pump(Stream from, Stream to) {
        byte[] buf = new byte[4096];
        try {
            int n;
            while ((n = from.Read(buf, 0, buf.Length)) > 0) { to.Write(buf, 0, n); to.Flush(); }
        } catch (Exception) {
        } finally { from.Close(); to.Close(); }
    }

    static void Start(ThreadStart run) {
        Thread t = new Thread(run);
        t.IsBackground = true;
        t.Start();
    }

    public static void Run(int port) {
        Start(delegate { while (Console.In.Read() >= 0) { } Environment.Exit(0); });
        Socket server = new Socket(Family, SocketType.Stream, (ProtocolType)3);
        server.Bind(new BthEndPoint());
        server.Listen(2);
        Publish(server.LocalEndPoint);
        Console.WriteLine("READY " + ((BthEndPoint)server.LocalEndPoint).Channel);
        while (true) {
            Socket phone = server.Accept();
            try {
                TcpClient game = new TcpClient("127.0.0.1", port);
                game.NoDelay = true;
                Stream a = new NetworkStream(phone, true), b = game.GetStream();
                Start(delegate { Pump(a, b); });
                Start(delegate { Pump(b, a); });
            } catch (Exception) { phone.Close(); }
        }
    }
}
'@
try { [KhameBluetooth]::Run($Port) }
catch { Write-Output ('no disponible (' + $_.Exception.GetBaseException().Message + ')'); exit 1 }
