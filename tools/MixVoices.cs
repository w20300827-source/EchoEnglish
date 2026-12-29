using System;
using System.IO;

// Kokoro v1.0, sherpa-onnx's 54-speaker table. Each row is a style vector
// for one phoneme length. Blend only matching lengths, prior to synthesis.
internal static class MixVoices
{
    const int VoiceBytes=510*256*sizeof(float);
    const int Aoede=1, Heart=3, Kore=5, Sarah=9, Isabella=22;
    static void Blend(byte[] input, byte[] output, int slot, int[] ids, float[] weights)
    {
        for(int offset=0;offset<VoiceBytes;offset+=sizeof(float))
        {
            float value=0;
            for(int n=0;n<ids.Length;n++)
                value+=weights[n]*BitConverter.ToSingle(input,ids[n]*VoiceBytes+offset);
            BitConverter.GetBytes(value).CopyTo(output,slot*VoiceBytes+offset);
        }
    }
    static void Main(string[] args)
    {
        var original=File.ReadAllBytes(args[0]);
        if(!BitConverter.IsLittleEndian || original.Length!=54*VoiceBytes)
            throw new InvalidDataException("Expected the verified Kokoro v1.0 voice table.");
        var result=(byte[])original.Clone();
        Blend(original,result,0,new[]{Sarah,Aoede,Kore,Isabella},new[]{.35f,.21f,.28f,.16f});
        Blend(original,result,1,new[]{Heart,Sarah,Isabella},new[]{.48f,.25f,.27f});
        File.WriteAllBytes(args[1],result);
    }
}
