OPTION CASEMAP:NONE

.code

PUBLIC validStars
PUBLIC average_x100

validStars PROC
    cmp ecx, 1
    jb  validStars_invalid
    cmp ecx, 5
    setbe al
    movzx eax, al
    ret

validStars_invalid:
    xor eax, eax
    ret
validStars ENDP

average_x100 PROC
    mov eax, ecx
    mov r10d, ecx

    mov r11d, edx
    add rax, r11
    lea r10, [r10 + r11*2]

    mov r11d, r8d
    add rax, r11
    lea r11, [r11 + r11*2]
    add r10, r11

    mov r11d, r9d
    add rax, r11
    shl r11, 2
    add r10, r11

    mov r11d, DWORD PTR [rsp+28h]
    add rax, r11
    lea r11, [r11 + r11*4]
    add r10, r11

    test rax, rax
    jz   average_x100_empty

    mov r8, rax
    mov rax, r10
    imul rax, 100
    mov r11, r8
    shr r11, 1
    add rax, r11
    xor edx, edx
    div r8
    ret

average_x100_empty:
    xor eax, eax
    ret
average_x100 ENDP

END
