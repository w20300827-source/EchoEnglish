package com.echolearn.local;

final class Native {
    static {
        System.loadLibrary("onnxruntime");
        System.loadLibrary("sherpa-onnx-c-api");
        System.loadLibrary("echo");
    }
    interface Listener { void progress(byte[] fragment); }
    static native void prepare(byte[] directory);
    static native byte[] generate(byte[] directory,int id,byte[] prompt,byte[] grammar,int limit,boolean chat,Listener receiver);
    static native void cancel(int id);
    static native byte[] recognize(byte[] directory,byte[] samples);
    static native float[] synthesize(byte[] directory,byte[] text,boolean chinese,int speaker,float speed);
    static native void unload();
}

