#include <jni.h>
#if defined(__x86_64__)
#include <android/log.h>
#endif
#include "llama.h"
#include "c-api.h"
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstring>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <vector>

// Android never starts a server. Each native operation has one serialized owner.
// Text, listening and narration can make independent progress.
namespace {
using std::string;
using std::vector;
std::mutex textLock, earLock, voiceLock;
std::once_flag backend;
std::atomic<int> running{0};
#if defined(__x86_64__)
// Avoid a per-layer thread barrier on virtual mobile CPUs.
constexpr int textThreads=1,voiceThreads=1;
#define BENCH(...) __android_log_print(ANDROID_LOG_INFO,"EchoTiming",__VA_ARGS__)
#else
constexpr int textThreads=4,voiceThreads=3;
#define BENCH(...) ((void)0)
#endif
llama_model *brain=nullptr;
llama_context *context=nullptr;
const SherpaOnnxOfflineRecognizer *ear=nullptr;
const SherpaOnnxOfflineTts *en=nullptr,*zh=nullptr;

string bytes(JNIEnv *env,jbyteArray s) {
    if(!s)return {};
    string value(env->GetArrayLength(s),'\0');
    env->GetByteArrayRegion(s,0,(jsize)value.size(),reinterpret_cast<jbyte*>(value.data()));
    return value;
}
jbyteArray out(JNIEnv *env,const string &s) {
    auto result=env->NewByteArray((jsize)s.size());
    if(result)env->SetByteArrayRegion(result,0,(jsize)s.size(),reinterpret_cast<const jbyte*>(s.data()));
    return result;
}
void error(JNIEnv *env,const char *message){
    if(!env->ExceptionCheck())env->ThrowNew(env->FindClass("java/lang/IllegalStateException"),message);
}
void discardText() {
    if(context){llama_free(context);context=nullptr;}
    if(brain){llama_model_free(brain);brain=nullptr;}
}
void loadBrain(const string &dir) {
    if(context)return;
    std::call_once(backend,[]{llama_backend_init();});
    auto m=llama_model_default_params();
    m.n_gpu_layers=0;
    brain=llama_model_load_from_file((dir+"/model.gguf").c_str(),m);
    if(!brain)throw std::runtime_error("model");
    auto c=llama_context_default_params();
    c.n_ctx=3584;c.n_batch=256;c.n_ubatch=128;c.n_threads=textThreads;c.n_threads_batch=textThreads;
    context=llama_init_from_model(brain,c);
    if(!context){discardText();throw std::runtime_error("context");}
}
bool cancelled(void*){return running.load(std::memory_order_relaxed)==0;}
struct Active {
    explicit Active(int id) {running.store(id);}
    ~Active(){running.store(0);}
};
void checked(bool ok,const char* label){if(!ok)throw std::runtime_error(label);}
void decode(llama_batch_ext *batch,const llama_token *ids,int offset,int n,bool output) {
    llama_batch_ext_clear(batch);
    for(int j=0;j<n;j++){
        int index=llama_batch_ext_add_token(batch,0,ids[j]);
        checked(index>=0,"batch");
        llama_pos position=offset+j;
        checked(llama_batch_ext_set_pos(batch,index,&position),"pos");
        checked(llama_batch_ext_set_output_logits(batch,index,output && j==n-1),"logits");
    }
    checked(!cancelled(nullptr),"cancel");
    checked(llama_process(context,LLAMA_PROCESS_TYPE_DECODE,batch)==0,"decode");
}
string complete(JNIEnv *env,const string &prompt,const string &grammar,int limit,bool chat,jobject receiver) {
    const auto *vocab=llama_model_get_vocab(brain);
    vector<llama_token> input(prompt.size()+32);
    int n=llama_tokenize(vocab,prompt.data(),(int)prompt.size(),input.data(),(int)input.size(),true,true);
    checked(n>0 && n+limit<=int(llama_n_ctx(context)),"length");
    BENCH("prompt tokens=%d",n);
    llama_set_abort_callback(context,cancelled,nullptr);
    llama_memory_clear(llama_get_memory(context),false);
    std::unique_ptr<llama_batch_ext,decltype(&llama_batch_ext_free)> batch(llama_batch_ext_init(context),llama_batch_ext_free);
    checked(bool(batch),"batch");
    for(int i=0;i<n;i+=256){
        int count=std::min(256,n-i);
        decode(batch.get(),input.data()+i,i,count,i+count==n);
    }
    BENCH("prefill done");
    std::unique_ptr<llama_sampler,decltype(&llama_sampler_free)> chain(llama_sampler_chain_init(llama_sampler_chain_default_params()),llama_sampler_free);
    auto add=[&](llama_sampler *s){checked(s!=nullptr,"format");llama_sampler_chain_add(chain.get(),s);};
    // Check the proposed token first, as in llama.cpp's common sampler.
    // Scanning the whole vocabulary every time is expensive on a phone.
    std::unique_ptr<llama_sampler,decltype(&llama_sampler_free)> constraint(
        grammar.empty()?nullptr:llama_sampler_init_grammar(vocab,grammar.c_str(),"root"),llama_sampler_free);
    checked(grammar.empty()||constraint!=nullptr,"format");
    add(llama_sampler_init_penalties(llama_vocab_n_tokens(vocab),64,chat?1.06f:1.02f,0.f,0.f));
    add(llama_sampler_init_top_k(chat?25:12));
    add(llama_sampler_init_top_p(.86f,1));
    add(llama_sampler_init_temp(chat?.40f:.12f));
    add(llama_sampler_init_dist(41));
    vector<llama_token_data> candidates(llama_vocab_n_tokens(vocab));
    auto propose=[&](bool filter){
        const float *scores=llama_get_logits_ith(context,-1);
        checked(scores!=nullptr,"scores");
        for(size_t j=0;j<candidates.size();j++)candidates[j]={(llama_token)j,scores[j],0.f};
        llama_token_data_array choices{candidates.data(),candidates.size(),-1,false};
        if(filter)llama_sampler_apply(constraint.get(),&choices);
        llama_sampler_apply(chain.get(),&choices);
        checked(choices.selected>=0 && (size_t)choices.selected<choices.size,"selection");
        return choices.data[choices.selected].id;
    };
    jmethodID update=receiver?env->GetMethodID(env->GetObjectClass(receiver),"progress","([B)V"):nullptr;
    string result;
    for(int i=0;i<limit;i++){
        checked(!cancelled(nullptr),"cancel");
        auto token=propose(false);
        if(constraint){
            llama_token_data test{token,1.f,0.f};
            llama_token_data_array one{&test,1,-1,false};
            llama_sampler_apply(constraint.get(),&one);
            if(!std::isfinite(test.logit))token=propose(true);
            llama_sampler_accept(constraint.get(),token);
        }
        llama_sampler_accept(chain.get(),token);
        if(i%20==0)BENCH("decoded=%d",i+1);
        if(llama_vocab_is_eog(vocab,token))break;
        char buf[1024];
        int len=llama_token_to_piece(vocab,token,buf,sizeof(buf),0,false);
        checked(len>=0,"piece");
        result.append(buf,len);
        if(update && std::memchr(buf,'"',len)){
            auto data=out(env,result);
            if(!data)return {};
            env->CallVoidMethod(receiver,update,data);
            env->DeleteLocalRef(data);
            if(env->ExceptionCheck())return {};
        }
        if(!grammar.empty() && !result.empty() && result.back()=='}')break;
        if(i+1<limit)decode(batch.get(),&token,n+i,1,true);
    }
    BENCH("generation complete");
    return result;
}
void loadEar(const string &root) {
    if(ear)return;
    auto path=root+"/ear/";
    string enc=path+"encoder.onnx",dec=path+"decoder.onnx",join=path+"joiner.onnx",tokens=path+"tokens.txt";
    SherpaOnnxOfflineRecognizerConfig c{};
    c.feat_config.sample_rate=16000;c.feat_config.feature_dim=80;
    c.model_config.transducer.encoder=enc.c_str();
    c.model_config.transducer.decoder=dec.c_str();
    c.model_config.transducer.joiner=join.c_str();
    c.model_config.tokens=tokens.c_str();
    c.model_config.num_threads=voiceThreads;c.model_config.provider="cpu";
    c.decoding_method="modified_beam_search";c.max_active_paths=4;
    ear=SherpaOnnxCreateOfflineRecognizer(&c);
    checked(ear!=nullptr,"recognizer");
}
const SherpaOnnxOfflineTts *voice(const string &root,bool mandarin){
    auto &handle=mandarin?zh:en;
    if(handle)return handle;
    auto prefix=root+(mandarin?"/zh/":"/en/");
    string tokens=prefix+"tokens.txt",model=prefix+"model.onnx",lex=prefix+"lexicon.txt";
    string rules=prefix+"date.fst,"+prefix+"number.fst,"+prefix+"phone.fst";
    string table=prefix+"voices.bin",dict=prefix+"espeak-ng-data";
    SherpaOnnxOfflineTtsConfig c{};
    c.model.provider="cpu";c.model.num_threads=mandarin?std::min(2,voiceThreads):voiceThreads;
    c.max_num_sentences=1;c.silence_scale=mandarin?.40f:.55f;
    if(mandarin) {
        auto &v=c.model.vits;
        v.model=model.c_str();v.tokens=tokens.c_str();v.lexicon=lex.c_str();
        v.noise_scale=.667f;v.noise_scale_w=.8f;v.length_scale=1.f;
        c.rule_fsts=rules.c_str();
    }else{
        auto &k=c.model.kokoro;
        k.model=model.c_str();k.tokens=tokens.c_str();k.voices=table.c_str();
        k.data_dir=dict.c_str();k.lexicon=lex.c_str();k.lang="en-us";k.length_scale=1.f;
    }
    handle=SherpaOnnxCreateOfflineTts(&c);
    checked(handle!=nullptr,"voice");
    return handle;
}
}

#define JNI(name) extern "C" JNIEXPORT
#define NATIVE(name) JNICALL Java_com_echolearn_local_Native_##name
JNI(cancel) void NATIVE(cancel)(JNIEnv*,jclass,jint id) {
    int old=id;
    running.compare_exchange_strong(old,0);
}
JNI(prepare) void NATIVE(prepare)(JNIEnv *e,jclass,jbyteArray path){
    try{
        std::lock_guard<std::mutex> guard(textLock);
        loadBrain(bytes(e,path));
    }catch(const std::exception& ex){error(e,ex.what());}
}
JNI(generate) jbyteArray NATIVE(generate)(JNIEnv *e,jclass,jbyteArray path,jint id,jbyteArray prompt,jbyteArray grammar,jint limit,jboolean chat,jobject progress){
    try{
        std::lock_guard<std::mutex> guard(textLock);
        Active job(id);
        loadBrain(bytes(e,path));
        auto result=complete(e,bytes(e,prompt),bytes(e,grammar),std::clamp<int>(limit,1,950),chat,progress);
        if(!e->ExceptionCheck())return out(e,result);
    }catch(const std::exception& ex){error(e,ex.what());}
    return nullptr;
}
JNI(recognize) jbyteArray NATIVE(recognize)(JNIEnv *e,jclass,jbyteArray path,jbyteArray pcm){
    try{
        std::lock_guard<std::mutex> guard(earLock);
        loadEar(bytes(e,path));
        const auto data=bytes(e,pcm);
        checked(data.size()>=6400 && data.size()<=1920000 && data.size()%2==0,"duration");
        vector<float> samples(data.size()/2+6400,0.f);
        float peak=0.f;
        for(size_t i=0;i<data.size()/2;i++){
            int16_t v;std::memcpy(&v,data.data()+i*2,2);
            float value=v/32768.f;
            samples[1600+i]=value;
            peak=std::max(peak,std::abs(value));
        }
        checked(peak>.004f,"quiet");
        if(peak<.12f)for(auto &v:samples)v*=std::min(10.f,.30f/peak);
        auto *stream=SherpaOnnxCreateOfflineStream(ear);
        checked(stream!=nullptr,"microphone");
        SherpaOnnxAcceptWaveformOffline(stream,16000,samples.data(),(int)samples.size());
        SherpaOnnxDecodeOfflineStream(ear,stream);
        auto *r=SherpaOnnxGetOfflineStreamResult(stream);
        auto result=out(e,(r && r->text)?r->text:"");
        if(r)SherpaOnnxDestroyOfflineRecognizerResult(r);
        SherpaOnnxDestroyOfflineStream(stream);
        return result;
    }catch(const std::exception &ex){error(e,ex.what());return nullptr;}
}
JNI(synthesize) jfloatArray NATIVE(synthesize)(JNIEnv *e,jclass,jbyteArray path,jbyteArray text,jboolean mandarin,jint speaker,jfloat speed){
    try{
        std::lock_guard<std::mutex> guard(voiceLock);
        auto *model=voice(bytes(e,path),mandarin);
        SherpaOnnxGenerationConfig c{};
        c.speed=speed*(mandarin?1.02f:.9625f);
        c.sid=mandarin?0:(speaker==3?1:0);
        c.silence_scale=mandarin?.4f:.55f;
        auto *a=SherpaOnnxOfflineTtsGenerateWithConfig(model,bytes(e,text).c_str(),&c,nullptr,nullptr);
        checked(a!=nullptr,"narration");
        int count=a->n;
        int expected=mandarin?22050:24000;
        if(count<160 || a->sample_rate!=expected || count>24000*120){
            SherpaOnnxDestroyOfflineTtsGeneratedAudio(a);throw std::runtime_error("audio");
        }
        auto result=e->NewFloatArray(count);
        if(result)e->SetFloatArrayRegion(result,0,count,a->samples);
        SherpaOnnxDestroyOfflineTtsGeneratedAudio(a);
        return result;
    }catch(const std::exception &ex){error(e,ex.what());return nullptr;}
}
JNI(unload) void NATIVE(unload)(JNIEnv*,jclass){
    {
        std::lock_guard<std::mutex> guard(textLock);
        discardText();
    }
    {
        std::lock_guard<std::mutex> guard(earLock);
        if(ear)SherpaOnnxDestroyOfflineRecognizer(ear);
        ear=nullptr;
    }
    {
        std::lock_guard<std::mutex> guard(voiceLock);
        if(en)SherpaOnnxDestroyOfflineTts(en);
        if(zh)SherpaOnnxDestroyOfflineTts(zh);
        en=nullptr;zh=nullptr;
    }
}

