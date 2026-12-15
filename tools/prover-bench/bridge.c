#include <jni.h>
#include <stdint.h>

extern char *arxon_run(int32_t method, const char *input);
extern void arxon_free(char *output);

JNIEXPORT jstring JNICALL
Java_xyz_arxonchain_app_ArxonProverPlugin_compute(JNIEnv *env, jclass cls, jint method, jstring body) {
    (void)cls;
    if (!body) return NULL;
    const char *input = (*env)->GetStringUTFChars(env, body, NULL);
    if (!input) return NULL;
    char *result = arxon_run(method, input);
    (*env)->ReleaseStringUTFChars(env, body, input);
    if (!result) return NULL;
    // The prover returns ASCII JSON (hex strings and unsigned decimal values).
    jstring response = (*env)->NewStringUTF(env, result);
    arxon_free(result);
    return response;
}
