;; Star-rating math for college and library feedback. Rebuild: npm run build:asm
(module
  ;; 1 if 1 <= stars <= 5, else 0 (unsigned compare also rejects 0 and negatives)
  (func (export "valid") (param $s i32) (result i32)
    (i32.lt_u (i32.sub (local.get $s) (i32.const 1)) (i32.const 5)))

  ;; average * 100, rounded, from the number of 1..5 star ratings; 0 when empty
  (func (export "average_x100") (param $a i32) (param $b i32) (param $c i32) (param $d i32) (param $e i32) (result i32)
    (local $n i64) (local $sum i64) (local $w i64)
    (local.set $n (i64.extend_i32_u (local.get $a)))
    (local.set $sum (local.get $n))
    (local.set $w (i64.extend_i32_u (local.get $b)))
    (local.set $n (i64.add (local.get $n) (local.get $w)))
    (local.set $sum (i64.add (local.get $sum) (i64.mul (local.get $w) (i64.const 2))))
    (local.set $w (i64.extend_i32_u (local.get $c)))
    (local.set $n (i64.add (local.get $n) (local.get $w)))
    (local.set $sum (i64.add (local.get $sum) (i64.mul (local.get $w) (i64.const 3))))
    (local.set $w (i64.extend_i32_u (local.get $d)))
    (local.set $n (i64.add (local.get $n) (local.get $w)))
    (local.set $sum (i64.add (local.get $sum) (i64.mul (local.get $w) (i64.const 4))))
    (local.set $w (i64.extend_i32_u (local.get $e)))
    (local.set $n (i64.add (local.get $n) (local.get $w)))
    (local.set $sum (i64.add (local.get $sum) (i64.mul (local.get $w) (i64.const 5))))
    (if (result i32) (i64.eqz (local.get $n))
      (then (i32.const 0))
      (else (i32.wrap_i64 (i64.div_u
        (i64.add (i64.mul (local.get $sum) (i64.const 100)) (i64.div_u (local.get $n) (i64.const 2)))
        (local.get $n)))))))
