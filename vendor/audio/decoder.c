#include <stdint.h>
#include <string.h>
#include <emscripten.h>
#include <libavcodec/avcodec.h>
#include <libavutil/mem.h>
#include <libavutil/samplefmt.h>

typedef struct {
  AVCodecContext *context;
  AVPacket *packet;
  AVFrame *frame;
} Decoder;

EMSCRIPTEN_KEEPALIVE
void decoder_close(Decoder *decoder) {
  if (!decoder) return;
  av_frame_free(&decoder->frame);
  av_packet_free(&decoder->packet);
  avcodec_free_context(&decoder->context);
  av_free(decoder);
}

EMSCRIPTEN_KEEPALIVE
Decoder *decoder_open(const char *name, const uint8_t *config, int size, int rate, int channels) {
  const AVCodec *codec = avcodec_find_decoder_by_name(name);
  if (!codec || size < 0 || size > 1024 * 1024) return NULL;
  Decoder *decoder = av_mallocz(sizeof(*decoder));
  if (!decoder) return NULL;
  decoder->context = avcodec_alloc_context3(codec);
  decoder->packet = av_packet_alloc();
  decoder->frame = av_frame_alloc();
  AVCodecContext *context = decoder->context;
  if (!context || !decoder->packet || !decoder->frame) goto failed;

  context->sample_rate = rate;
  av_channel_layout_default(&context->ch_layout, channels);
  context->pkt_timebase = (AVRational) { 1, 1000000 };
  if (size) {
    context->extradata = av_mallocz((size_t) size + AV_INPUT_BUFFER_PADDING_SIZE);
    if (!context->extradata) goto failed;
    memcpy(context->extradata, config, (size_t) size);
    context->extradata_size = size;
  }
  if (avcodec_open2(context, codec, NULL) < 0) goto failed;
  return decoder;

failed:
  decoder_close(decoder);
  return NULL;
}

EMSCRIPTEN_KEEPALIVE
int decoder_send(Decoder *decoder, const uint8_t *data, int size, double timestamp) {
  if (!size) return avcodec_send_packet(decoder->context, NULL);
  const int result = av_new_packet(decoder->packet, size);
  if (result < 0) return result;
  memcpy(decoder->packet->data, data, (size_t) size);
  decoder->packet->pts = (int64_t) timestamp;
  const int sent = avcodec_send_packet(decoder->context, decoder->packet);
  av_packet_unref(decoder->packet);
  return sent;
}

EMSCRIPTEN_KEEPALIVE
int decoder_receive(Decoder *decoder) {
  const int result = avcodec_receive_frame(decoder->context, decoder->frame);
  if (result == AVERROR(EAGAIN) || result == AVERROR_EOF) return 0;
  return result < 0 ? result : decoder->frame->nb_samples;
}

EMSCRIPTEN_KEEPALIVE
int decoder_channels(const Decoder *decoder) { return decoder->frame->ch_layout.nb_channels; }

EMSCRIPTEN_KEEPALIVE
int decoder_rate(const Decoder *decoder) { return decoder->frame->sample_rate; }

EMSCRIPTEN_KEEPALIVE
double decoder_timestamp(const Decoder *decoder) { return (double) decoder->frame->pts; }

EMSCRIPTEN_KEEPALIVE
int decoder_copy(const Decoder *decoder, float *planar) {
  const AVFrame *frame = decoder->frame;
  const int channels = frame->ch_layout.nb_channels;
  const int samples = frame->nb_samples;
  const int is_planar = av_sample_fmt_is_planar(frame->format);
  const enum AVSampleFormat packed = av_get_packed_sample_fmt(frame->format);
  for (int channel = 0; channel < channels; channel++) {
    const void *data = frame->extended_data[is_planar ? channel : 0];
    for (int sample = 0; sample < samples; sample++) {
      const int offset = is_planar ? sample : sample * channels + channel;
      float value;
      switch (packed) {
        case AV_SAMPLE_FMT_U8: value = (((const uint8_t *) data)[offset] - 128) / 128.0f; break;
        case AV_SAMPLE_FMT_S16: value = ((const int16_t *) data)[offset] / 32768.0f; break;
        case AV_SAMPLE_FMT_S32: value = ((const int32_t *) data)[offset] / 2147483648.0f; break;
        case AV_SAMPLE_FMT_FLT: value = ((const float *) data)[offset]; break;
        case AV_SAMPLE_FMT_DBL: value = (float) ((const double *) data)[offset]; break;
        default: return -1;
      }
      planar[channel * samples + sample] = value;
    }
  }
  return 0;
}
