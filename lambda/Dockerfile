# Pinned by digest (#551); Dependabot's docker ecosystem moves it when AWS updates the 3.12 tag.
FROM public.ecr.aws/lambda/python:3.12@sha256:ad2f55fe2cf91a997bc986410cab85a41b7c7bae65ba881e69173a76d022133e

COPY requirements.txt .
RUN pip install --require-hashes -r requirements.txt
# No PR job builds this image, so check here that the ffmpeg from pip runs in it.
RUN python -c "import imageio_ffmpeg; imageio_ffmpeg.get_ffmpeg_exe()"

COPY src/looper ${LAMBDA_TASK_ROOT}/looper

ENV NUMBA_CACHE_DIR=/tmp/numba_cache

CMD ["looper.handler.handler"]
