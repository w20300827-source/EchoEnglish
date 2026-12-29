import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;
import java.security.MessageDigest;
import java.util.stream.Stream;

// Host-side APK assembly. Model data is separate from Android resources to
// avoid aapt's in-memory size limits. The SHA-256 list is covered by APK signing.
final class PackApk {
    static final Path mobile=Path.of(".build/mobile"), models=Path.of("app/models");
    static final Map<String,Path> items=new TreeMap<>();
    static void addTree(Path root,String prefix)throws IOException{
        try(Stream<Path> files=Files.walk(root)){
            files.filter(Files::isRegularFile).forEach(p->items.put(prefix+root.relativize(p).toString().replace('\\','/'),p));
        }
    }
    static void weights()throws Exception{
        Path en=models.resolve("kokoro-multi-lang-v1_0");
        Path zh=models.resolve("vits-piper-zh_CN-xiao_ya-medium");
        Path ear=mobile.resolve("sherpa-onnx-x-asr-zipformer-transducer-zh-en-punct-int8-2026-06-03");
        items.put("model.gguf",mobile.resolve("get/Qwen3.5-2B-Q4_K_M.gguf"));
        items.put("ear/encoder.onnx",ear.resolve("encoder-epoch-99-avg-1.int8.onnx"));
        items.put("ear/decoder.onnx",ear.resolve("decoder-epoch-99-avg-1.onnx"));
        items.put("ear/joiner.onnx",ear.resolve("joiner-epoch-99-avg-1.int8.onnx"));
        items.put("ear/tokens.txt",ear.resolve("tokens.txt"));
        for(String f:List.of("tokens.txt","model.onnx","voices.bin"))items.put("en/"+f,en.resolve(f));
        items.put("en/lexicon.txt",en.resolve("lexicon-us-en.txt"));
        addTree(en.resolve("espeak-ng-data"),"en/espeak-ng-data/");
        for(String f:List.of("tokens.txt","lexicon.txt","date.fst","number.fst","phone.fst"))items.put("zh/"+f,zh.resolve(f));
        items.put("zh/model.onnx",zh.resolve("zh_CN-xiao_ya-medium.onnx"));
    }
    static void entry(ZipOutputStream z,String name,InputStream stream,long length,long crc)throws Exception{
        ZipEntry next=new ZipEntry(name);
        if(crc>=0){
            next.setMethod(ZipEntry.STORED);next.setSize(length);next.setCrc(crc);next.setCompressedSize(length);
        }
        z.putNextEntry(next);
        try(InputStream in=stream){in.transferTo(z);}
        z.closeEntry();
    }
    static void file(ZipOutputStream z,String name,Path f)throws Exception{
        entry(z,name,Files.newInputStream(f),Files.size(f),-1);
    }
    public static void main(String[] args)throws Exception{
        Path outDir=mobile.resolve("pack");
        boolean compact=args.length>0&&args[0].equals("test-update");
        weights();
        try(ZipOutputStream out=new ZipOutputStream(new BufferedOutputStream(Files.newOutputStream(outDir.resolve("raw.apk")),1048576))){
            out.setLevel(4);
            try(ZipFile base=new ZipFile(outDir.resolve("base.apk").toFile())){
                for(Enumeration<? extends ZipEntry> e=base.entries();e.hasMoreElements();){
                    ZipEntry x=e.nextElement();
                    // aapt2 for Windows can emit backslashes below assets/. Android
                    // AssetManager expects forward slashes even inside the ZIP.
                    entry(out,x.getName().replace('\\','/'),base.getInputStream(x),x.getSize(),x.getMethod()==ZipEntry.STORED?x.getCrc():-1);
                }
            }
            file(out,"classes.dex",outDir.resolve("dex/classes.dex"));
            for(String abi:List.of("arm64-v8a","x86_64")){
                String path="lib/"+abi+"/";
                file(out,path+"libecho.so",mobile.resolve("bin-"+abi+"/libecho.so"));
                for(String f:List.of("libonnxruntime.so","libsherpa-onnx-c-api.so"))
                    file(out,path+f,mobile.resolve("sherpa/jniLibs/"+abi+"/"+f));
            }
            StringBuilder list=new StringBuilder();
            MessageDigest hash=MessageDigest.getInstance("SHA-256");
            CRC32 crc=new CRC32();
            byte[] block=new byte[1048576];
            long total=0;
            for(var f:items.entrySet()){
                Path path=f.getValue();
                String name=f.getKey();
                if(name.contains("..")||name.contains("\t")||name.contains("\n"))throw new IOException("Unsafe resource path");
                long size=Files.size(path);total+=size;
                crc.reset();hash.reset();
                try(InputStream stream=Files.newInputStream(path)){
                    int n;while((n=stream.read(block))!=-1){crc.update(block,0,n);hash.update(block,0,n);}
                }
                list.append(size).append('\t').append(HexFormat.of().formatHex(hash.digest())).append('\t').append(name).append('\n');
                if(!compact)entry(out,"assets/models/"+name,Files.newInputStream(path),size,crc.getValue());
            }
            System.out.println("Model files: "+items.size()+", "+total+" bytes");
            byte[] table=list.toString().getBytes(StandardCharsets.UTF_8);
            Files.write(outDir.resolve("weights.tsv"),table);
            entry(out,"assets/weights.tsv",new ByteArrayInputStream(table),table.length,-1);
        }
        try(ZipFile apk=new ZipFile(outDir.resolve("raw.apk").toFile())){
            for(String p:List.of("assets/ui/index.html","assets/ui/phone.js","assets/ui/app.js","assets/ui/audio.js","assets/ui/chat.js","assets/lessons.json","assets/weights.tsv","classes.dex","lib/arm64-v8a/libecho.so")){
                if(apk.getEntry(p)==null)throw new IOException("Missing: "+p);
            }
            if(!compact)for(String k:items.keySet())if(apk.getEntry("assets/models/"+k)==null)throw new IOException(k);
        }
    }
}

