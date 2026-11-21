param([Parameter(Mandatory=$true)][string]$Spec)
$ErrorActionPreference = 'Stop'
$code = @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
public static class CuaJob {
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct Startup { public int cb; public string reserved,desktop,title; public int x,y,xsize,ysize,xcount,ycount,fill,flags; public short show,reserved2; public IntPtr reservedPtr,stdin,stdout,stderr; }
 [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public IntPtr process,thread; public int processId,threadId; }
 [StructLayout(LayoutKind.Sequential)] struct Io { public ulong a,b,c,d,e,f; }
 [StructLayout(LayoutKind.Sequential)] struct Basic { public long a,b; public uint flags; public UIntPtr min,max; public uint active; public UIntPtr affinity; public uint priority,scheduling; }
 [StructLayout(LayoutKind.Sequential)] struct Extended { public Basic basic; public Io io; public UIntPtr processMemory,jobMemory,peakProcess,peakJob; }
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr a,string b);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr a,int b,IntPtr c,uint d);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr a,int b,IntPtr c,uint d,IntPtr e);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcess(string a,StringBuilder b,IntPtr c,IntPtr d,bool e,uint f,IntPtr g,string h,ref Startup i,out ProcessInfo j);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr a,IntPtr b);
 [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(IntPtr a);
 [DllImport("kernel32.dll",SetLastError=true)] static extern uint WaitForSingleObject(IntPtr a,uint b);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr a,out uint b);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateJobObject(IntPtr a,uint b);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateProcess(IntPtr a,uint b);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool CloseHandle(IntPtr a);
 static void Check(bool ok) { if(!ok) throw new Win32Exception(Marshal.GetLastWin32Error()); }
 static string Quote(string s) { var b=new StringBuilder("\""); int n=0; foreach(char c in s) { if(c=='\\') { n++; continue; } if(c=='\"') { b.Append('\\',n*2+1); b.Append(c); n=0; continue; } b.Append('\\',n); n=0; b.Append(c); } b.Append('\\',n*2); b.Append('\"'); return b.ToString(); }
 public static int Run(string[] args,string cwd,int timeout) {
  IntPtr job=IntPtr.Zero; ProcessInfo p=new ProcessInfo(); bool assigned=false;
  try {
   job=CreateJobObject(IntPtr.Zero,null); Check(job!=IntPtr.Zero);
   var limit=new Extended(); limit.basic.flags=0x2000; int size=Marshal.SizeOf(limit); IntPtr ptr=Marshal.AllocHGlobal(size);
   try { Marshal.StructureToPtr(limit,ptr,false); Check(SetInformationJobObject(job,9,ptr,(uint)size)); } finally { Marshal.FreeHGlobal(ptr); }
   var cmd=new StringBuilder(); foreach(var arg in args) { if(cmd.Length>0) cmd.Append(' '); cmd.Append(Quote(arg)); }
   var startup=new Startup(); startup.cb=Marshal.SizeOf(startup);
   Check(CreateProcess(null,cmd,IntPtr.Zero,IntPtr.Zero,false,0x08000004,IntPtr.Zero,cwd,ref startup,out p));
   Check(AssignProcessToJobObject(job,p.process)); assigned=true; Check(ResumeThread(p.thread)!=0xffffffff);
   uint wait=WaitForSingleObject(p.process,(uint)timeout); if(wait==0x102) return -2; Check(wait==0);
   uint code; Check(GetExitCodeProcess(p.process,out code)); return unchecked((int)code);
  } finally {
   if(p.process!=IntPtr.Zero && !assigned) TerminateProcess(p.process,1);
   if(job!=IntPtr.Zero) {
    Check(TerminateJobObject(job,1));
    IntPtr accounting=Marshal.AllocHGlobal(48);
    try { do { Check(QueryInformationJobObject(job,1,accounting,48,IntPtr.Zero)); if(Marshal.ReadInt32(accounting,40)==0) break; System.Threading.Thread.Sleep(10); } while(true); } finally { Marshal.FreeHGlobal(accounting); CloseHandle(job); }
   }
   if(p.thread!=IntPtr.Zero) CloseHandle(p.thread);
   if(p.process!=IntPtr.Zero) CloseHandle(p.process);
  }
 }
}
'@
try {
 Add-Type -TypeDefinition $code
 $data = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Spec)) | ConvertFrom-Json
 $result = [CuaJob]::Run([string[]]$data.command,[string]$data.cwd,[int]$data.timeout_ms)
 @{returncode=$result;start_failed=$false;timed_out=($result -eq -2)} | ConvertTo-Json -Compress
} catch {
 @{returncode=$null;start_failed=$true;timed_out=$false} | ConvertTo-Json -Compress
}
