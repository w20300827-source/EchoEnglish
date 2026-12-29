package com.echolearn.local;

import android.util.LruCache;
import java.io.ByteArrayOutputStream;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.util.regex.*;
import org.json.*;

final class Voice {
    private final byte[] directory;
    private final LruCache<String,byte[]> memory=new LruCache<String,byte[]>(10*1024*1024) {
        @Override protected int sizeOf(String key,byte[] value){return value.length;}
    };
    static final int HZ=24000;
    private static final Pattern PART=Pattern.compile("[A-Za-z][A-Za-z0-9, .?!'&:/%+\\-]*|[^A-Za-z]+");
    private static final Pattern VALID=Pattern.compile("[\\p{L}\\d]");
    private static final Pattern ZH=Pattern.compile("[\\u3400-\\u9fff]");
    Voice(byte[] dir){directory=dir;}
    void clear(){memory.evictAll();}
    private static final float[][] FIR=coefficients();
    private static float[][] coefficients(){
        float[][] table=new float[160][16];
        for(int p=0;p<160;p++){
            double sum=0;
            for(int k=0;k<16;k++){
                double x=Math.PI*(k-7-p/160.0);
                double w=x==0?1:(Math.sin(x)/x)*(Math.sin(x/8)/(x/8));
                table[p][k]=(float)w;
                sum+=w;
            }
            for(int k=0;k<16;k++)table[p][k]/=(float)sum;
        }
        return table;
    }
    private static float[] upsample(float[] input){
        float[] result=new float[(int)Math.round(input.length*160.0/147)];
        for(int i=0;i<result.length;i++){
            int p=(i*147)%160,start=(i*147)/160-7;
            float v=0;
            for(int k=Math.max(0,-start);k<16&&start+k<input.length;k++)v+=input[start+k]*FIR[p][k];
            result[i]=v;
        }
        return result;
    }
    private static void header(byte[] bytes) {
        ByteBuffer b=ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(0x46464952).putInt(bytes.length-8).putInt(0x45564157).putInt(0x20746d66);
        b.putInt(16).putShort((short)1).putShort((short)1).putInt(HZ).putInt(HZ*2).putShort((short)2).putShort((short)16);
        b.putInt(0x61746164).putInt(bytes.length-44);
    }
    byte[] speak(String text,int voice,float speed,Engine.Job job)throws Exception{
        if(text.length()>400||!(speed>=.6f&&speed<=1.5f))throw new IllegalArgumentException();
        text=text.replace('’','\'').replace('‘',' ').replace('“',' ').replace('”',' ').replace('…','.').replace('—',',').replaceAll("\\s+"," ").trim();
        String key=voice+"/"+speed+"/"+text;
        byte[] stored=memory.get(key);
        if(stored!=null)return stored;
        Matcher match=PART.matcher(text);
        float peak=.1f;
        float[] result=new float[HZ*6];
        int count=0;
        while(match.find()){
            job.check();
            String part=match.group().trim();
            if(!VALID.matcher(part).find())continue;
            boolean zh=ZH.matcher(part).find();
            float[] a=Native.synthesize(directory,part.getBytes(StandardCharsets.UTF_8),zh,voice,speed);
            if(zh)a=upsample(a);
            int start=0,end=a.length;
            while(start<end && Math.abs(a[start])<.005f)start++;
            while(end>start && Math.abs(a[end-1])<.005f)end--;
            if(end==start)continue;
            start=Math.max(0,start-640);end=Math.min(end+880,a.length);
            if(count>0)count+=HZ/18;
            if(count+end-start>HZ*120)throw new IllegalArgumentException();
            if(result.length<count+end-start)result=java.util.Arrays.copyOf(result,Math.max(count+end-start,result.length*2));
            for(int i=start;i<end;i++){peak=Math.max(peak,Math.abs(a[i]));result[count++]=a[i];}
        }
        if(count<=100)throw new IllegalArgumentException();
        byte[] data=new byte[44+count*2];
        header(data);
        ByteBuffer out=ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);
        out.position(44);
        float scale=Math.min(2f,.94f/peak)*32767f;
        for(int i=0;i<count;i++)out.putShort((short)(result[i]*scale));
        memory.put(key,data);
        return data;
    }
    byte[] export(JSONArray lines,int voice,float speed,Engine.Job job)throws Exception{
        if(lines.length()<1||lines.length()>64)throw new IllegalArgumentException();
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        out.write(new byte[44]);
        int total=0;
        for(int i=0;i<lines.length();i++){
            job.check();
            String line=lines.getString(i);
            if((total+=line.length())>4000)throw new IllegalArgumentException();
            byte[] wave=speak(line,voice,speed,job);
            if(i>0)out.write(new byte[HZ*3/5]);
            out.write(wave,44,wave.length-44);
            if(out.size()>32*1024*1024)throw new IllegalArgumentException();
        }
        out.write(new byte[HZ*2/5]);
        byte[] wav=out.toByteArray();header(wav);return wav;
    }
}

