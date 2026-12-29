package com.echolearn.local;

import android.content.Context;
import android.os.StatFs;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.ZipFile;
import java.util.zip.ZipEntry;

final class Models {
    interface Progress { void update(int percent); }
    static final class Entry {
        final long size;
        final String digest,path;
        Entry(String line)throws IOException{
            String[] p=line.split("\t",3);
            if(p.length!=3||p[2].startsWith("/")||p[2].contains("..")||p[2].contains("\\"))throw new IOException("path");
            size=Long.parseLong(p[0]);digest=p[1];path=p[2];
        }
    }
    private static String hex(byte[] hash){
        StringBuilder s=new StringBuilder();
        for(byte b:hash){s.append(Character.forDigit((b>>>4)&15,16)).append(Character.forDigit(b&15,16));}
        return s.toString();
    }
    // Extract into private storage once. A completed file can be reused after a
    // stopped installation. No network or shared external storage is involved.
    static synchronized File install(Context app,Progress progress)throws Exception{
        File dir=new File(app.getNoBackupFilesDir(),"voice-language-v1");
        if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("dir");
        List<Entry> all=new ArrayList<>();
        try(BufferedReader reader=new BufferedReader(new InputStreamReader(app.getAssets().open("weights.tsv"),StandardCharsets.UTF_8))){
            String row;
            while((row=reader.readLine())!=null)if(!row.isEmpty())all.add(new Entry(row));
        }
        if(all.size()<10)throw new IOException("index");
        File info=new File(dir,".ready");
        Properties have=new Properties();
        if(info.isFile())try(InputStream in=new FileInputStream(info)){have.load(in);}
        List<Entry> needed=new ArrayList<>();
        long total=0;
        for(Entry x:all)if(new File(dir,x.path).length()!=x.size||!x.digest.equals(have.getProperty(x.path))){
            needed.add(x);total+=x.size;
        }
        if(needed.isEmpty())return dir;
        if(new StatFs(dir.getAbsolutePath()).getAvailableBytes()<total+64L*1024*1024)throw new IOException("space");
        long done=0;
        int percent=-1;
        byte[] buffer=new byte[512*1024];
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        try(ZipFile apk=new ZipFile(app.getApplicationInfo().sourceDir)){
            for(Entry x:needed){
                if(Thread.interrupted())throw new InterruptedException();
                ZipEntry packed=apk.getEntry("assets/models/"+x.path);
                if(packed==null||packed.getSize()!=x.size)throw new IOException("apk");
                File target=new File(dir,x.path);
                File parent=target.getParentFile();
                if(!parent.isDirectory()&&!parent.mkdirs())throw new IOException("folder");
                File tmp=new File(parent,target.getName()+".writing");
                sha.reset();
                try(InputStream in=apk.getInputStream(packed);FileOutputStream out=new FileOutputStream(tmp)){
                    int n;
                    while((n=in.read(buffer))!=-1){
                        if(Thread.interrupted())throw new InterruptedException();
                        sha.update(buffer,0,n);out.write(buffer,0,n);
                        done+=n;
                        int p=(int)(100*done/Math.max(1,total));
                        if(p!=percent){percent=p;progress.update(p);}
                    }
                    if(x.size>1_000_000)out.getFD().sync();
                }
                if(!hex(sha.digest()).equals(x.digest)||!tmp.renameTo(target))throw new IOException("integrity");
                have.setProperty(x.path,x.digest);
                if(x.size>2_000_000)save(info,have);
            }
        }
        save(info,have);
        return dir;
    }
    private static void save(File file,Properties p)throws IOException{
        File part=new File(file.getParentFile(),".updating");
        try(FileOutputStream out=new FileOutputStream(part)){p.store(out,"Echo local models");out.getFD().sync();}
        if(!part.renameTo(file))throw new IOException("ready");
    }
}

